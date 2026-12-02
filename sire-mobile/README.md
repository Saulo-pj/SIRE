# SiRE passenger app

The Expo client uses the configurable `EXPO_PUBLIC_POS_URL` HTTP origin for the existing LAN/NFC laboratory. Keep it as a private-network HTTP URL for local work; the app continues to reject insecure remote HTTP origins. A remote API must use HTTPS.

## Web build for Vercel

Set the Vercel project root to `sire-mobile`. The project builds with `npm run build:web` and publishes `dist`. Configure `EXPO_PUBLIC_POS_URL` to an HTTPS API reachable from the deployed site. A private LAN URL is only suitable for a local device and cannot serve Vercel users.

The current POS API is intentionally LAN-only and is not a public production payment backend. Do not expose it or connect real funds. Production deployment requires a separately secured HTTPS API or the planned Supabase-backed transaction service.

## Supabase onboarding

Apply `../supabase/migrations/20261202000000_sire_core.sql` to a Supabase project. Configure `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in the Expo/Vercel environment to enable email OTP, profile persistence, and private carné uploads. The Supabase email template must include the six-digit `{{ .Token }}` value. The carné bucket is private; only the authenticated user can upload or read files under their own UUID folder. Verification and approved fares remain server-controlled.

When Supabase credentials are absent, onboarding OTP accepts any six digits only when the LAN server explicitly enables demo access. The current HTTP repository remains the source for lab fares, balances, and payments. Fare choices are requests only; CONADIS benefits remain at the regular rate until an ATU-reviewed fare policy explicitly supports the selected blue/yellow credential.

The app uses shared React Native views and explicit SiRE colors instead of Material UI components. `secureStorage` uses native SecureStore on mobile and browser session storage on web.

## Recargas, rutas y tarjetas físicas

- Recargas con tarjeta/Yape/Plin son simulaciones locales. El formulario de tarjeta valida formato pero no envía ni guarda PAN/CVV; el código Yape/Plin solo valida seis dígitos. El API acredita el saldo del laboratorio y el comprobante se puede compartir o descargar. Un proveedor real requiere integrar su SDK/API y verificar la confirmación antes de acreditar fondos.
- El planificador usa un grafo esquemático incluido en `src/data/limaRoutes.js`. El costo se calcula con el tarifario/perfil aprobado disponible; los tiempos y recorridos no sustituyen datos oficiales de operación. Solo se muestra ETA en vivo cuando existe telemetría Tigrillo.
- La lectura NFC necesita una compilación nativa/de desarrollo en un teléfono compatible; Expo Go y web no incluyen el módulo. Después de instalar dependencias, genera la app con `npx expo run:android --device` o `npx expo run:ios --device`. El UID escaneado se compara con el código temporal de 12 caracteres emitido por el lector RC522; no se vincula una tarjeta basándose solo en su UID o número impreso.
