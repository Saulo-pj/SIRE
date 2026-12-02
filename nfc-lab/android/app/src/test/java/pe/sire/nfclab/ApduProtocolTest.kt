package pe.sire.nfclab
import org.junit.Assert.assertEquals
import org.junit.Test

class ApduProtocolTest {
    private fun answer(hex: String) = ApduProtocol.hex(ApduProtocol.reply(ApduProtocol.decode(hex), "AND-0123456789ABCDEF")).replace(" ", "")
    @Test fun selectAndErrors() {
        val select = "00A4040009${ApduProtocol.AID}"
        assertEquals("534952457C414E442D303132333435363738394142434445469000", answer(select))
        assertEquals(answer(select), answer(select + "00"))
        assertEquals("6A82", answer("00A4040009010203040506070809"))
        assertEquals("6700", answer(select.dropLast(2)))
        assertEquals("6D00", answer("00B00000"))
        assertEquals("6E00", answer("80A40400"))
        assertEquals("6A86", answer("00A40000"))
        assertEquals("6C00", answer(select + "01"))
    }
}
