package pe.sire.mobile.lan

import java.math.BigInteger
import java.nio.ByteBuffer
import java.security.KeyFactory
import java.security.Signature
import java.security.spec.X509EncodedKeySpec

internal data class HceReceipt(val amountCents: Long, val balanceCents: Long)

internal fun verifyReceipt(publicKey: ByteArray, credential: String, nonce: ByteArray, receipt: ByteArray): HceReceipt {
    require(nonce.size == 16 && receipt.size == 72)
    val amounts = receipt.copyOfRange(0, 8)
    val key = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(publicKey))
    val r = BigInteger(1, receipt.copyOfRange(8, 40)).toByteArray()
    val s = BigInteger(1, receipt.copyOfRange(40, 72)).toByteArray()
    val der = byteArrayOf(0x30, (r.size+s.size+4).toByte(), 0x02, r.size.toByte()) + r + byteArrayOf(0x02, s.size.toByte()) + s
    val valid = Signature.getInstance("SHA256withECDSA").run {
        initVerify(key)
        update("SIRE-HCE-RECEIPT-V1|$credential|".toByteArray(Charsets.US_ASCII))
        update(nonce)
        update(amounts)
        verify(der)
    }
    require(valid) { "Recibo NFC sin firma válida" }
    val values = ByteBuffer.wrap(amounts)
    return HceReceipt(Integer.toUnsignedLong(values.int), Integer.toUnsignedLong(values.int))
}
