import {useEffect,useRef,useState} from 'react'
import {updateCard,type CardGrant,type SecureCardAdapter} from '../../sire-mobile/src/services/signed-card-update'

export default function UpdateCard({grant,issuer,ownerId,adapter,onSuccess}:{
  grant:CardGrant; issuer:CryptoKey; ownerId:string; adapter:SecureCardAdapter;
  onSuccess?:(balanceCents:number)=>void
}) {
  const active=useRef<AbortController|null>(null)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  useEffect(()=>()=>active.current?.abort(),[])
  async function run() {
    if(active.current)return
    const controller=new AbortController()
    active.current=controller
    const audio=typeof AudioContext==='function'?new AudioContext():null
    void audio?.resume().catch(()=>{})
    setBusy(true);setMessage('Acerca tu tarjeta al lector NFC.')
    try {
      const balance=await updateCard(adapter,grant,ownerId,issuer,controller.signal)
      if(controller.signal.aborted){void audio?.close().catch(()=>{});return}
      setMessage('Tarjeta actualizada. Nuevo saldo S/ '+(balance/100).toFixed(2))
      if(audio?.state==='running'){
        const tone=audio.createOscillator(), volume=audio.createGain()
        tone.frequency.setValueAtTime(740,audio.currentTime)
        volume.gain.setValueAtTime(.08,audio.currentTime)
        volume.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.2)
        tone.connect(volume).connect(audio.destination)
        tone.onended=()=>{void audio.close().catch(()=>{})}
        tone.start();tone.stop(audio.currentTime+.2)
      }else void audio?.close().catch(()=>{})
      onSuccess?.(balance)
    }catch(error){
      void audio?.close().catch(()=>{})
      if(!controller.signal.aborted)setMessage(error instanceof Error?error.message:'No se pudo actualizar la tarjeta.')
    }finally{
      active.current=null
      if(!controller.signal.aborted)setBusy(false)
    }
  }
  return <section><h2>Actualizar mi tarjeta</h2>
    <button disabled={busy} onClick={()=>void run()}>Acercar tarjeta</button>
    <p role="status">{message}</p>
  </section>
}
