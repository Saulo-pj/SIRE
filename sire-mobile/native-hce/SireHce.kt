package pe.sire.mobile.lan

import android.content.ComponentName
import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.pm.PackageManager
import android.nfc.NfcAdapter
import android.nfc.cardemulation.CardEmulation
import android.nfc.cardemulation.HostApduService
import android.os.Bundle
import android.os.Build
import android.os.SystemClock
import android.util.Base64
import org.json.JSONObject
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Arguments
import com.facebook.react.uimanager.ViewManager
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

private object PaymentWindow {
    @Volatile private var expiresAt = 0L
    fun open() { expiresAt = SystemClock.elapsedRealtime() + 30_000 }
    fun close() { expiresAt = 0 }
    fun active() = SystemClock.elapsedRealtime() < expiresAt
}

private const val receiptStorage = "sire_hce_receipts"

class SireHcePackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(SireHceModule(context))
    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class SireHceModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "SireHce"

    @ReactMethod
    fun notifyPayment(id: String, title: String, body: String, promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                promise.resolve(false)
                return
            }
            val manager = context.getSystemService(NotificationManager::class.java)
            if (!manager.areNotificationsEnabled()) { promise.resolve(false); return }
            val channel = "sire-approved-payments"
            manager.createNotificationChannel(NotificationChannel(channel, "Pagos de pasaje", NotificationManager.IMPORTANCE_HIGH))
            if (manager.getNotificationChannel(channel).importance == NotificationManager.IMPORTANCE_NONE) { promise.resolve(false); return }
            val notification = Notification.Builder(context, channel).setSmallIcon(android.R.drawable.stat_notify_more)
                .setContentTitle(title).setContentText(body).setCategory(Notification.CATEGORY_STATUS)
                .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).setOnlyAlertOnce(true)
            context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
                notification.setContentIntent(PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE))
            }
            manager.notify(id, 1, notification.build())
            promise.resolve(true)
        } catch (_: Exception) { promise.resolve(false) }
    }

    @ReactMethod
    fun trustReceipts(scope: String, publicKey: String, promise: Promise) {
        val saved = context.getSharedPreferences(receiptStorage, 0).edit().putString("public:$scope", publicKey).commit()
        if (saved) promise.resolve(null) else promise.reject("HCE_RECEIPT_STORAGE", "No se pudo guardar la clave del servidor.")
    }

    @ReactMethod
    fun latestReceipt(scope: String, promise: Promise) {
        promise.resolve(context.getSharedPreferences(receiptStorage, 0).getString("receipt:$scope", null))
    }

    @ReactMethod
    fun identity(promise: Promise) {
        try {
            check(context.packageManager.hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION)) { "Este Android no admite emulación de tarjeta NFC." }
            check(NfcAdapter.getDefaultAdapter(context)?.isEnabled == true) { "Activa NFC en el teléfono." }
            val result = Arguments.createMap().apply {
                putString("credentialId", LabCredential.get(context))
                putString("publicKey", HceKey.publicKey())
            }
            promise.resolve(result)
        } catch (error: Exception) {
            promise.reject("HCE_UNAVAILABLE", error.message, error)
        }
    }

    @ReactMethod
    fun arm(scope: String, promise: Promise) {
        val activity = context.currentActivity
        val adapter = NfcAdapter.getDefaultAdapter(context)
        if (activity == null || adapter?.isEnabled != true) {
            promise.reject("HCE_UNAVAILABLE", "Abre SiRE y activa NFC en el teléfono.")
            return
        }
        activity.runOnUiThread {
            try {
                check(CardEmulation.getInstance(adapter).setPreferredService(activity, ComponentName(context, SireWalletApduService::class.java))) {
                    "Android no pudo seleccionar SiRE como tarjeta NFC activa."
                }
                if (!context.getSharedPreferences(receiptStorage, 0).edit().putString("activeScope", scope).commit()) {
                    throw IllegalStateException("No se pudo preparar el recibo NFC.")
                }
                PaymentWindow.open()
                promise.resolve(null)
            } catch (error: Exception) {
                promise.reject("HCE_UNAVAILABLE", error.message, error)
            }
        }
    }

    @ReactMethod
    fun disarm() {
        PaymentWindow.close()
        val activity = context.currentActivity ?: return
        val adapter = NfcAdapter.getDefaultAdapter(context) ?: return
        activity.runOnUiThread { runCatching { CardEmulation.getInstance(adapter).unsetPreferredService(activity) } }
    }
}

class SireWalletApduService : HostApduService() {
    private val worker = Executors.newSingleThreadExecutor()
    private val generation = AtomicInteger()
    private var authentication: HceAuthentication? = null
    @Volatile private var nonce: ByteArray? = null
    @Volatile private var proofSent = false
    private var fragment = 0
    private val receipt = ByteArray(72)

    private fun receiveReceipt(command: ByteArray): ByteArray {
        val challenge = nonce ?: return ApduProtocol.decode("6985")
        if (!proofSent || fragment >= 3 || command.size != 29 || command[2].toInt() != fragment || command[3] != 0.toByte() || command[4] != 24.toByte()) return ApduProtocol.decode("6985")
        command.copyInto(receipt, fragment * 24, 5)
        if (++fragment < 3) return ApduProtocol.decode("9000")
        return try {
            val storage = getSharedPreferences(receiptStorage, MODE_PRIVATE)
            val scope = checkNotNull(storage.getString("activeScope", null))
            val key = Base64.decode(checkNotNull(storage.getString("public:$scope", null)), Base64.DEFAULT)
            val verified = verifyReceipt(key, LabCredential.get(this), challenge, receipt)
            val record = JSONObject().put("id", ApduProtocol.hex(challenge).replace(" ", ""))
                .put("amountCents", verified.amountCents).put("balanceCents", verified.balanceCents)
                .put("receivedAt", System.currentTimeMillis()).toString()
            check(storage.edit().putString("receipt:$scope", record).commit())
            PaymentWindow.close()
            ApduProtocol.decode("9000")
        } catch (_: Exception) { ApduProtocol.decode("6982") }
    }

    override fun processCommandApdu(commandApdu: ByteArray, extras: Bundle?): ByteArray? {
        if (!PaymentWindow.active()) return ApduProtocol.decode("6985")
        if (commandApdu.firstOrNull() == 0x80.toByte()) {
            if(commandApdu.getOrNull(1)==0x30.toByte())return receiveReceipt(commandApdu)
            if(proofSent)return ApduProtocol.decode("6985")
            val session = authentication ?: return ApduProtocol.decode("6985")
            val request = generation.get()
            worker.execute {
                val reply = try { session.reply(commandApdu) } catch (_: Exception) { ApduProtocol.decode("6F00") }
                if (generation.get() == request && PaymentWindow.active()) {
                    if (reply.size == 34 && commandApdu[1] == 0x20.toByte()) nonce=commandApdu.copyOfRange(5,21)
                    if (reply.size == 34 && commandApdu[1] == 0x21.toByte()) proofSent=true
                    sendResponseApdu(reply)
                }
            }
            return null
        }
        generation.incrementAndGet()
        nonce=null;fragment=0;proofSent=false
        val credential = LabCredential.get(this)
        val reply = ApduProtocol.reply(commandApdu, credential)
        authentication = if (reply.size == 27) HceAuthentication(credential, HceKey::sign) else null
        return reply
    }

    override fun onDeactivated(reason: Int) { generation.incrementAndGet(); authentication = null; if(proofSent)PaymentWindow.close() }
    override fun onDestroy() { onDeactivated(0); worker.shutdownNow(); super.onDestroy() }
}
