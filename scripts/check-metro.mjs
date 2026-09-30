// Verifica la entrega del bundle nativo iOS. No sustituye abrirlo en Expo Go.
const base = process.argv[2] || 'http://localhost:8081';
const response = await fetch(base, { headers: { 'expo-platform': 'ios', accept: 'application/expo+json' }, signal: AbortSignal.timeout(15000) });
if (!response.ok) throw new Error(`Manifest: HTTP ${response.status}`);
const manifest = await response.json();
if (!manifest.launchAsset?.url) throw new Error('Metro no devolvió launchAsset para iOS');
console.log(`Manifest iOS: SDK ${manifest.extra?.expoClient?.sdkVersion ?? 'disponible'}`);
const bundle = await fetch(manifest.launchAsset.url, { signal: AbortSignal.timeout(180000) });
if (!bundle.ok) throw new Error(`Bundle iOS: HTTP ${bundle.status}\n${await bundle.text()}`);
const bytes = (await bundle.arrayBuffer()).byteLength;
if (bytes < 1000) throw new Error('Bundle iOS inesperadamente pequeño');
console.log(`Bundle nativo iOS servido por Metro: ${bytes} bytes. Falta validación visual en iPhone.`);
