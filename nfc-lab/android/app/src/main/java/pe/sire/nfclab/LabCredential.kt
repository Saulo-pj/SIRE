package pe.sire.nfclab
import android.content.Context
import java.security.SecureRandom

object LabCredential {
    @Synchronized fun get(context:Context):String {
        val prefs=context.getSharedPreferences("sire_lab",Context.MODE_PRIVATE)
        return prefs.getString("credential",null)?:run{
            val bytes=ByteArray(8).also{SecureRandom().nextBytes(it)}
            ("AND-"+ApduProtocol.hex(bytes).replace(" ","")).also{prefs.edit().putString("credential",it).apply()}
        }
    }
}
