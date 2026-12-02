package pe.sire.nfclab

import org.junit.Assert.*
import org.junit.Test
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec

class HceAuthenticationTest {
    @Test fun challengeSignatureAndContinuation(){
        val keys=KeyPairGenerator.getInstance("EC").apply{initialize(ECGenParameterSpec("secp256r1"))}.generateKeyPair()
        var signed=byteArrayOf();var der=byteArrayOf()
        val auth=HceAuthentication("AND-0123456789ABCDEF"){message->
            signed=message;Signature.getInstance("SHA256withECDSA").run{initSign(keys.private);update(message);sign().also{der=it}}
        }
        assertArrayEquals(ApduProtocol.decode("6985"),auth.reply(ApduProtocol.decode("8021000000")))
        val nonce="000102030405060708090A0B0C0D0E0F"
        val first=auth.reply(ApduProtocol.decode("8020000010${nonce}00"))
        val second=auth.reply(ApduProtocol.decode("8021000000"))
        assertEquals(34,first.size);assertEquals(34,second.size)
        assertArrayEquals(HceAuthentication.derToRaw(der),first.take(32).toByteArray()+second.take(32).toByteArray())
        assertArrayEquals("SIRE-HCE-V1|AND-0123456789ABCDEF|".toByteArray()+ApduProtocol.decode(nonce),signed)
        assertTrue(Signature.getInstance("SHA256withECDSA").run{initVerify(keys.public);update(signed);verify(der)})
        assertArrayEquals(ApduProtocol.decode("6985"),auth.reply(ApduProtocol.decode("8021000000")))
        assertArrayEquals(ApduProtocol.decode("6700"),auth.reply(ApduProtocol.decode("8020000000")))
    }
    @Test fun invalidDerIsRejected(){
        for(value in listOf("", "300602010102010180", "3006020180020101", "300702020001020101")){
            try{HceAuthentication.derToRaw(ApduProtocol.decode(value));fail("Accepted malformed DER") }catch(_:IllegalArgumentException){}
        }
    }
}
