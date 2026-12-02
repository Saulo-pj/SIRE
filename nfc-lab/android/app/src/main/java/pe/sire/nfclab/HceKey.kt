package pe.sire.nfclab

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.Signature
import java.security.spec.ECGenParameterSpec

object HceKey {
    private const val alias="sire_hce_p256_v1"
    @Synchronized private fun entry():KeyStore.PrivateKeyEntry {
        val store=KeyStore.getInstance("AndroidKeyStore").apply{load(null)}
        if(!store.containsAlias(alias)){
            KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC,"AndroidKeyStore").apply{
                initialize(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_SIGN)
                    .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
                    .setDigests(KeyProperties.DIGEST_SHA256).build())
            }.generateKeyPair()
        }
        return store.getEntry(alias,null) as KeyStore.PrivateKeyEntry
    }
    fun publicKey():String=Base64.encodeToString(entry().certificate.publicKey.encoded,Base64.NO_WRAP)
    fun sign(message:ByteArray):ByteArray=Signature.getInstance("SHA256withECDSA").run{
        initSign(entry().privateKey);update(message);sign()
    }
}
