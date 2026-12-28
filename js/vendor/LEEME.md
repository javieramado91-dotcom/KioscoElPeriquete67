# Librerías de terceros (copias locales)

Están acá para no depender de otros servidores al abrir el sistema. No se editan a mano.

| Archivo | Origen | Licencia |
| --- | --- | --- |
| `barcode-detector.js` | `barcode-detector@3.2.6` (`/ponyfill`), empaquetado con esbuild | MIT |
| `zxing_reader.wasm` | `zxing-wasm@3.1.9` | MIT |

Solo se descargan en los navegadores que no traen lector de códigos propio.
En Chrome para Android se usa el lector del sistema y estos archivos no se bajan.
