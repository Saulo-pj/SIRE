export interface PaymentEvent {
  id: string
  card: string
  terminal: string
  reserve: string | null
  amount: number
  nonce: number
  occurredAt: string
  signature: string
}

export function paymentBytes(domain: string, event: Omit<PaymentEvent, 'signature'>) {
  return new TextEncoder().encode(JSON.stringify([
    'SIRE-PAYMENT-V1', domain, event.id, event.card, event.terminal,
    event.reserve, event.amount, event.nonce, event.occurredAt,
  ]))
}

export function decodeHex(value: string) {
  if (value.length % 2 || !/^[0-9a-f]+$/.test(value)) throw new Error('Hexadecimal inválido')
  return Uint8Array.from(value.match(/../g)!, pair => parseInt(pair, 16))
}

export async function signPayment(domain: string, event: Omit<PaymentEvent,'signature'>, terminalKey: CryptoKey): Promise<PaymentEvent> {
  const bytes = await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},terminalKey,paymentBytes(domain,event))
  const signature=Array.from(new Uint8Array(bytes),value=>value.toString(16).padStart(2,'0')).join('')
  return {...event,signature}
}
