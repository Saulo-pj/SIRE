export interface CardGrant {
  cardId: string
  ownerId: string
  nonce: number
  balanceCents: number
  expiresAt: number
  signature: string
}

// A native adapter must authenticate the chip, bind its identity and enforce the
// expected counter atomically in the secure application on the card.
export interface SecureCardAdapter {
  read(signal: AbortSignal): Promise<CardGrant>
  writeIfCurrent(current: CardGrant, grant: CardGrant, signal: AbortSignal): Promise<CardGrant>
}

export async function updateCard(adapter:SecureCardAdapter, grant:CardGrant, ownerId:string, issuer:CryptoKey, signal:AbortSignal) {
  async function verify(value:CardGrant) {
    if(value.ownerId!==ownerId||!Number.isSafeInteger(value.nonce)||value.nonce<0||
       !Number.isSafeInteger(value.balanceCents)||value.balanceCents<0||!Number.isSafeInteger(value.expiresAt)||
       !/^[0-9a-f]{128}$/.test(value.signature))throw new Error('Comprobante o propietario inválido')
    const data = new TextEncoder().encode(JSON.stringify([
      'SIRE-CARD-BALANCE-V1', value.cardId, value.ownerId, value.nonce, value.balanceCents, value.expiresAt
    ]))
    const signature=Uint8Array.from(value.signature.match(/../g)!,pair=>parseInt(pair,16))
    if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},issuer,signature,data))throw new Error('Firma de saldo inválida')
  }
  await verify(grant)
  if(grant.expiresAt<=Date.now())throw new Error('La actualización de saldo venció')
  const current=await adapter.read(signal)
  await verify(current)
  if(current.cardId!==grant.cardId||grant.nonce<=current.nonce)throw new Error('La tarjeta no coincide o ya tiene una versión igual o superior')
  const confirmed=await adapter.writeIfCurrent(current,grant,signal)
  await verify(confirmed)
  if(confirmed.cardId!==grant.cardId||confirmed.signature!==grant.signature)throw new Error('La tarjeta no confirmó el nuevo saldo')
  return confirmed.balanceCents
}
