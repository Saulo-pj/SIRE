package pe.sire.nfclab

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Only a device token is persisted, encrypted with an Android Keystore key. Never stores PIN/password. */
class WalletSession(context:Context) {
    private val prefs=context.getSharedPreferences("sire_encrypted_sessions",Context.MODE_PRIVATE)
    @Volatile var accessToken:String?=null
    var enrollmentToken:String?=null
    var user=JSONObject()
    private val alias="sire_wallet_device_v1"
    private fun key():SecretKey {
        val store=KeyStore.getInstance("AndroidKeyStore").apply{load(null)}
        (store.getKey(alias,null) as? SecretKey)?.let{return it}
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }
    fun remembered(origin:String):JSONObject? {
      val encoded=prefs.getString(origin,null)?:return null
      return runCatching {
        val parts=encoded.split(':')
        val cipher=Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE,key(),GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)))
        cipher.updateAAD(origin.toByteArray(Charsets.UTF_8))
        JSONObject(String(cipher.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),Charsets.UTF_8))
      }.getOrNull()
    }
    fun accept(origin:String,result:JSONObject) {
        user=result.getJSONObject("user")
        accessToken=result.getString("accessToken")
        enrollmentToken=null
        val device=result.optString("deviceToken").ifBlank{remembered(origin)?.optString("deviceToken")?:""}
        require(device.isNotBlank()){"Falta el identificador de dispositivo."}
        val payload=JSONObject().put("deviceToken",device).put("user",user).toString()
        val cipher=Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE,key());cipher.updateAAD(origin.toByteArray(Charsets.UTF_8))
        val encrypted=cipher.doFinal(payload.toByteArray(Charsets.UTF_8))
        prefs.edit().putString(origin,Base64.encodeToString(cipher.iv,Base64.NO_WRAP)+":"+Base64.encodeToString(encrypted,Base64.NO_WRAP)).apply()
    }
    fun forget(origin:String){prefs.edit().remove(origin).apply();accessToken=null;enrollmentToken=null;user=JSONObject()}
    fun lock(){accessToken=null;enrollmentToken=null}
}
