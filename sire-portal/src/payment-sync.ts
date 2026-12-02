import type {PaymentEvent} from '../../supabase/functions/_shared/payment.ts'

type Status = 'PENDING_SYNC' | 'VALIDATED' | 'CONFLICT_REJECTED'
type QueueEntry = {event:PaymentEvent; status:Status; reason?:string}

export class SyncManager {
  private database: Promise<IDBDatabase>
  private running?: Promise<void>
  private timer?: ReturnType<typeof setInterval>
  private readonly wake = () => { void this.flush().catch(()=>{}) }

  constructor(private endpoint: string, terminalId: string) {
    if(new URL(endpoint).protocol!=='https:')throw new Error('La sincronización requiere HTTPS')
    this.database = new Promise((resolve,reject)=>{
      const request=indexedDB.open('sire-payments-'+terminalId,1)
      request.onupgradeneeded=()=>request.result.createObjectStore('offline_transactions_queue',{keyPath:'event.id'})
      request.onsuccess=()=>resolve(request.result)
      request.onerror=()=>reject(request.error)
    })
  }

  private async operation<T>(mode:IDBTransactionMode, action:(store:IDBObjectStore)=>IDBRequest<T>) {
    const database=await this.database
    return new Promise<T>((resolve,reject)=>{
      const transaction=database.transaction('offline_transactions_queue',mode)
      const request=action(transaction.objectStore('offline_transactions_queue'))
      transaction.oncomplete=()=>resolve(request.result)
      transaction.onabort=()=>reject(transaction.error)
      transaction.onerror=()=>reject(transaction.error)
    })
  }

  async enqueue(event:PaymentEvent) {
    await this.operation('readwrite',store=>store.add({event,status:'PENDING_SYNC'} satisfies QueueEntry))
    this.wake()
  }

  start() {
    if(this.timer!==undefined)return
    window.addEventListener('online',this.wake)
    this.timer=setInterval(this.wake,15000)
    this.wake()
  }

  stop() {
    window.removeEventListener('online',this.wake)
    clearInterval(this.timer)
    this.timer=undefined
  }

  flush() {
    this.running??=this.sendPending().finally(()=>{this.running=undefined})
    return this.running
  }

  private async sendPending() {
    const rows:QueueEntry[]=await this.operation('readonly',store=>store.getAll())
    for(const row of rows.filter(value=>value.status==='PENDING_SYNC').sort((a,b)=>a.event.nonce-b.event.nonce)){
      const response=await fetch(this.endpoint,{method:'POST',redirect:'error',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(row.event),signal:AbortSignal.timeout(10000)})
      if(!response.ok)throw new Error('Sincronización HTTP '+response.status)
      const ack=await response.json()
      if(ack.id!==row.event.id||!['PENDING_SYNC','VALIDATED','CONFLICT_REJECTED'].includes(ack.sync_status))throw new Error('Respuesta de sincronización inválida')
      if(ack.sync_status==='PENDING_SYNC')continue
      await this.operation('readwrite',store=>store.put({...row,status:ack.sync_status,reason:ack.reason}))
    }
  }
}
