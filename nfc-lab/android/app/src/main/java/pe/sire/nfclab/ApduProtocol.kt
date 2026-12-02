package pe.sire.nfclab

/** Short SELECT by DF name, optional Le=00. No authentication or payment. */
object ApduProtocol {
    const val AID = "F0534952454C414201"
    fun hex(data: ByteArray) = data.joinToString(" ") { "%02X".format(it.toInt() and 255) }
    fun decode(value: String) = value.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
    fun reply(command: ByteArray, credential: String): ByteArray {
        if (command.size < 4) return decode("6700")
        if (command[0] != 0.toByte()) return decode("6E00")
        if (command[1] != 0xA4.toByte()) return decode("6D00")
        if (command[2] != 4.toByte() || command[3] != 0.toByte()) return decode("6A86")
        if (command.size < 5) return decode("6700")
        val length = command[4].toInt() and 255
        if (length == 0 || command.size !in (5 + length)..(6 + length)) return decode("6700")
        if (command.size == 6 + length && command.last() != 0.toByte()) return decode("6C00")
        if (!command.copyOfRange(5, 5 + length).contentEquals(decode(AID))) return decode("6A82")
        require(credential.matches(Regex("AND-[0-9A-F]{16}")))
        return "SIRE|$credential".toByteArray(Charsets.US_ASCII) + decode("9000")
    }
}
