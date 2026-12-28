# Librerías de terceros (copias locales)

Están acá para no depender de otros servidores al abrir el sistema: carga más rápido y
sigue andando aunque ese servidor se caiga. No se editan a mano.

| Archivo | Origen | Licencia |
| --- | --- | --- |
| `supabase.js` | `@supabase/supabase-js@2.116.0`, empaquetado con esbuild (solo `createClient`) | MIT |
| `chart.js` | `chart.js@4.4.1` (`dist/chart.umd.js`); solo se baja al abrir Estadísticas | MIT |
| `barcode-detector.js` | `barcode-detector@3.2.6` (`/ponyfill`), empaquetado con esbuild | MIT |
| `zxing_reader.wasm` | `zxing-wasm@3.1.9` | MIT |
| `../../assets/fuentes/*.woff2` | `@fontsource/barlow-condensed` (latin 600 y 800) | OFL 1.1 |
| íconos de `js/nucleo/iconos.js` | `lucide-static@1.96.0` | ISC |

El lector (`barcode-detector.js` y el `.wasm`) solo se descarga en los navegadores que no
traen uno propio. Chrome para Android usa el del sistema y no los baja.

Para actualizar una: `echo "export { createClient } from '@supabase/supabase-js'" | npx esbuild
--bundle --format=esm --minify --outfile=js/vendor/supabase.js` (y lo mismo con las demás).
