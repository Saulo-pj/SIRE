package pe.sire.nfclab

import android.nfc.cardemulation.HostApduService
import android.os.Bundle
import android.util.Log
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

class SireApduService : HostApduService() {
    private val worker=Executors.newSingleThreadExecutor()
    private val generation=AtomicInteger(0)
    @Volatile private var authentication:HceAuthentication?=null
    override fun processCommandApdu(commandApdu: ByteArray, extras: Bundle?): ByteArray? {
        if(commandApdu.firstOrNull()==0x80.toByte()){
            val auth=authentication?:return ApduProtocol.decode("6985")
            val current=generation.get()
            worker.execute{
                val reply=try{auth.reply(commandApdu)}catch(error:Exception){Log.e("SireHCE","Firma NFC rechazada",error);ApduProtocol.decode("6F00")}
                if(generation.get()==current)sendResponseApdu(reply)
            }
            return null
        }
        val prefs = getSharedPreferences("sire_lab", MODE_PRIVATE)
        val credential = LabCredential.get(this)
        val reply = ApduProtocol.reply(commandApdu, credential)
        val ok = reply.takeLast(2) == listOf(0x90.toByte(), 0.toByte())
        generation.incrementAndGet()
        authentication=if(ok)HceAuthentication(credential,HceKey::sign) else null
        val count = prefs.getLong("request_count", 0L) + 1L
        val time = SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS", Locale.ROOT).apply {
            timeZone = TimeZone.getTimeZone("America/Lima")
        }.format(Date())
        val message = "Solicitud NFC #$count · $time (Lima)\nRX ${ApduProtocol.hex(commandApdu)}\n" +
            (if (ok) "Comando SELECT AID procesado\n" else "Comando rechazado\n") +
            "Respuesta entregada a Android (transmisión RF pendiente de confirmar en Arduino)\nTX ${ApduProtocol.hex(reply)}"
        Log.i("SireHCE", message)
        prefs.edit().putLong("request_count", count).putString("last", message).apply()
        return reply
    }
    override fun onDeactivated(reason: Int) {
        generation.incrementAndGet();authentication=null
        Log.i("SireHCE", "Desactivado: $reason")
    }
    override fun onDestroy(){generation.incrementAndGet();authentication=null;worker.shutdownNow();super.onDestroy()}
}
