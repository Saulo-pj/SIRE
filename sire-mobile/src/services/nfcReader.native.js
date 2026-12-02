import NfcManager, { NfcTech } from 'react-native-nfc-manager';

export async function scanNfcUid() {
  const supported = await NfcManager.isSupported();
  if (!supported) throw new Error('Este teléfono no cuenta con lector NFC compatible.');
  if (!(await NfcManager.isEnabled())) throw new Error('Activa NFC en los ajustes del teléfono y vuelve a intentar.');

  let requested = false;
  try {
    await NfcManager.start();
    await NfcManager.requestTechnology(NfcTech.NfcA);
    requested = true;
    const tag = await NfcManager.getTag({ readNdef: false });
    const uid = tag?.id?.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
    if (!uid) throw new Error('No se pudo leer el identificador de esta tarjeta.');
    return uid;
  } finally {
    if (requested) await NfcManager.cancelTechnologyRequest();
  }
}
