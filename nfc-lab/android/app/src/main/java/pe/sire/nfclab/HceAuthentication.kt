package pe.sire.nfclab

/** Two short response APDUs keep the signature below the reader's 64-byte FIFO. */
class HceAuthentication(private val credential:String, private val sign:(ByteArray)->ByteArray) {
    private var signature:ByteArray?=null
    fun reply(command:ByteArray):ByteArray {
        if(command.size<4)return ApduProtocol.decode("6700")
        if(command[0]!=0x80.toByte())return ApduProtocol.decode("6E00")
        if(command[2]!=0.toByte()||command[3]!=0.toByte())return ApduProtocol.decode("6A86")
        return when(command[1].toInt() and 255){
            0x20->{
                signature=null
                if(command.size!=22||command[4]!=16.toByte()||command.last()!=0.toByte())return ApduProtocol.decode("6700")
                val message="SIRE-HCE-V1|$credential|".toByteArray(Charsets.US_ASCII)+command.copyOfRange(5,21)
                signature=derToRaw(sign(message))
                signature!!.copyOfRange(0,32)+ApduProtocol.decode("9000")
            }
            0x21->{
                if(command.size!=5||command[4]!=0.toByte())return ApduProtocol.decode("6700")
                val value=signature?:return ApduProtocol.decode("6985")
                signature=null
                value.copyOfRange(32,64)+ApduProtocol.decode("9000")
            }
            else->ApduProtocol.decode("6D00")
        }
    }
    companion object {
        fun derToRaw(der:ByteArray):ByteArray {
            require(der.size in 8..72 && der[0]==0x30.toByte() && (der[1].toInt() and 255)==der.size-2)
            val raw=ByteArray(64);var pos=2
            repeat(2){part->
                require(pos+2<=der.size && der[pos++]==2.toByte())
                val length=der[pos++].toInt() and 255
                require(length in 1..33 && pos+length<=der.size && (der[pos].toInt() and 128)==0)
                val skip=if(length>1&&der[pos]==0.toByte())1 else 0
                if(skip==1)require((der[pos+1].toInt() and 128)!=0)
                val size=length-skip;require(size<=32)
                der.copyInto(raw,part*32+32-size,pos+skip,pos+length);pos+=length
            }
            require(pos==der.size);return raw
        }
    }
}
