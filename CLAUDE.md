# El Periquete — Contexto del proyecto (ancla para nuevas sesiones)

> **Leé esto primero al empezar cada sesión.** Resume qué es el proyecto, cómo está
> hecho, cómo se publica y todo lo construido hasta hoy.
> **Última actualización: 2027-01-02.**

> **Migración terminada:** consultar `MIGRACION_FIREBASE_SUPABASE.md`.
> Producción usa Supabase tanto para Authentication como para los datos del
> schema `kiosco`. El frontend no carga Firebase. Los archivos de Firebase y sus
> scripts se conservan únicamente como referencia histórica y rollback.

---

## 1. Qué es

Sistema web de gestión para la despensa/kiosco **"El Periquete"** (Argentina).
Lo usa **Javier** (dueño, **NO técnico**) y una empleada (tampoco muy técnica).
Por eso todo tiene que ser **simple, intuitivo, en español rioplatense, mobile-first**.

- **Dueño / interlocutor:** Javier Amado — `javieramado91@gmail.com`.
- Hablale en **criollo/argentino**, sin tecnicismos. Explicá con analogías.
- **Verificá las cosas antes de hacerlo probar** (Javier se frustra si "no funciona").

## 2. Stack y arquitectura

- **HTML + CSS + JavaScript puro** (ES Modules vía `importmap`, **sin frameworks, sin build step**).
- **Supabase Auth**: correo/contraseña, sesión persistente y recuperación de clave.
- **Datos de negocio:** Supabase PostgreSQL, schema `kiosco`, SDK JS v2.
- **Sitio estático** servido por Vercel, con `/api/config` para entregar solo la
  URL y publishable key públicas de Supabase.
- Hay scripts Node locales para chequeos y migración de datos; las credenciales
  administrativas nunca van al frontend ni a Vercel.

### Despliegue (importante)
- **GitHub:** `https://github.com/javieramado91-dotcom/KioscoElPeriquete67` (rama `main`).
- **Vercel:** se despliega **solo con cada push a `main`**. URL pública: `https://kiosco-el-periquete67.vercel.app`.
- Flujo de trabajo: editar → `git add/commit/push` → Vercel publica en ~30–60s.
- **Verificación sin login**: como no se puede navegar al dominio de la app desde el navegador
  controlado, y los guardados necesitan la sesión de Javier, se verifica leyendo los archivos
  publicados con `curl` (ej. `curl -s .../js/cuentas.js | grep ...`). El **build de Vercel**
  se confirma con las herramientas MCP de Vercel (`list_deployments`, estado `READY`).
- IDs Vercel: project `prj_W3rEHfe41qqDjHmcxiMSbT32z5kg`, team `team_nkTMXZTZn6NIYlPjppLChYkp`.

### Supabase y respaldo heredado
- Proyecto principal: **`uxdnedasfycjuopplrdh`**; Kiosco usa el schema `kiosco`.
- La autenticación y el perfil activo de Javier están enlazados por UUID Supabase.
- RLS exige sesión Supabase válida y perfil activo; las seis tablas mantienen RLS.
- Firebase `kioscoelperiquete67` conserva el snapshot original, pero no participa
  del login ni de la operación del sitio publicado.

## 3. Estructura de carpetas

```
index.html            -> login (entrada)
pages/                -> una página por sección; todas cargan js/app.js
js/app.js             -> marco (encabezado, menú) y cambio de sección SIN recargar
js/vistas/            -> una sección por archivo; exporta montar(ctx)
js/nucleo/            -> sesion, datos (copia local + actualización), avisos (mensajes y
                         confirmaciones), capa (ventanas y botón "atrás"), pistola (lector USB), iconos
js/components/        -> lector (pide un código: pistola en la PC, cámara en el celular), scanner (cámara),
                         alta-rapida (carga escaneando), producto (fila y cartel del precio),
                         ultimos-dias (Inicio y Cargar ganancia en la PC), teclado (peso, importe y corregir),
                         ticket (no fiscal), falta-codigo (código desconocido al vender), sin-codigo (precios)
js/services/          -> acceso a Supabase y al catálogo gratuito de códigos
js/utils/             -> format, codigos, rubros, vencimientos, feriados, html (escaparHTML), pantalla (¿es PC?)
js/vendor/            -> librerías de terceros en copia local (ver LEEME.md)
js/supabase/          -> cliente Supabase para auth y schema kiosco
css/estilos.css       -> todos los estilos; los colores son variables al principio
assets/               -> logo.webp (el que se usa), logo.png (original), íconos y fuentes
supabase/migrations/  -> schema, RLS y migraciones de autenticación
firebase/             -> referencia histórica y rollback; no se carga en producción
```

### Cómo funciona la app (renovación de dic/2026)
- **No recarga entre secciones.** `app.js` reemplaza el contenido y cambia la dirección, así que
  los enlaces viejos (`pages/precios.html`) y el botón atrás siguen andando.
- **Muestra primero lo guardado.** `ctx.datos(clave, traer, pintar)` dibuja la última copia
  (sessionStorage) y la actualiza por atrás. Después de guardar, pasar `true` como 4º parámetro.
- **La sesión se abre sin esperar** al servidor y se valida por atrás. Quien protege los datos es
  la RLS de Supabase, no la pantalla. Sin conexión no se cierra la sesión.
- **Sin servidores de terceros** para el código: Supabase JS, Chart.js y el lector son copias locales.
- Se renovó por partes: servicios, base y reglas quedaron iguales; cambió la capa de pantallas.

## 4. Módulos hechos

1. **Login** (`index.html` + `js/login.js`) — Supabase Auth, con recuperación de contraseña.
2. **Inicio** — lo que entró hoy y en el mes, productos por vencer y accesos. En la PC, en lugar de
   los accesos: últimos 7 días y quién debe. La consulta de precios NO va acá (lo pidió Javier).
3. **Ganancias** — 1 registro por día (id = fecha) con lo que entró. Lo escribe la caja al cerrar. La carga a
   mano ya no está en el menú (Javi, 1/1/2027): queda como enlace dentro de Caja, para días sin caja.
4. **Stock** (`inventario`) — dos formas de cargar: **escaneando** (`components/alta-rapida.js`:
   escanear → una pantalla con lo que falte → guardar → siguiente) y **paso a paso** (asistente de
   8 pasos). Los datos se completan, si están, desde bases públicas gratuitas por código
   (Open Food / Beauty / Products Facts). El precio lo pone siempre Javier. Tocar un producto lo
   edita; eliminar está adentro (solo admin).
5. **Precios** — con la cámara, por texto o con la pistola. Si el código no está, se
   carga en el momento. El botón amarillo del medio abre directo la cámara, igual que
   `precios.html?escanear=1` (estando en Ventas, ese botón lee para la venta). El filtro **Por peso y sin
   código** (`components/sin-codigo.js`) es una planilla: se escribe el precio y Enter pasa al de abajo.
   Trae nombres comunes sin precio (`utils/comunes.js`); un precio nunca se inventa.
6. **Vencimientos** — agrupa por estado y ordena por rubro, con filtro y resumen.
7. **Estadísticas** — números, gráficos (Chart.js) y detalle de ganancias.
8. **Cuentas Corrientes** — **fiado**. En la PC se ven juntas la lista y la cuenta elegida; en el
   celular la cuenta ocupa la pantalla. Fiar / Cobrar (efectivo o transferencia) con suma de varios
   importes y aviso de cómo queda; se **corrige** tocando el renglón del historial y queda "antes $X";
   saldo a favor; **pizarra** de anotaciones; WhatsApp con el mensaje listo (lo envía la persona).
   Un cliente con historial se **archiva**, no se borra.
   - Los saldos los suma la base (vista `kiosco.cuentas`, `listarSaldos()`): la API devuelve como
     mucho 1000 filas por pedido, así que no hay que traer todos los movimientos para sumarlos.
   - El `id` del movimiento lo pone la pantalla: reintentar después de un corte no lo duplica.
   - **Caja:** lo fiado no es plata que entró; el pago sí. Los pagos viven solo en `movimientos` y la
     caja los lee de ahí en la base (`kiosco_private.caja_renglones`), sin copiarlos.
   - Necesita la migración `20270102030000`. Cálculos y pruebas: `js/utils/cuentas.js`, `tests/cuentas.test.js`.
9. **Caja** (`caja`) — abrir a la mañana, anotar lo que paga cada cliente y cerrar a la noche. Al cerrar,
   el total queda en `ganancias` del día en que se ABRIÓ. Ver "Caja" más abajo.

10. **Ventas** (`ventas`) — el mostrador: sumar, cobrar y ticket no fiscal. Ver "Ventas" más abajo.

**Lector de códigos** (`components/scanner.js`): usa el lector propio de Chrome en Android y, en los
demás, la copia local de `js/vendor/`. Exige dos lecturas iguales y dígito de control válido. Si la
cámara falla explica por qué y deja usar una foto o escribir el código. Los códigos se comparan con
`js/utils/codigos.js` (UPC y EAN con 0 adelante son el mismo).

**Pistola lectora** (`nucleo/pistola.js`, solo en equipos con mouse): reconoce la ráfaga de teclas en
cualquier pantalla, sin hacer clic antes, termine en Enter, Tab o nada. Deja como estaba el campo
enfocado y nunca guarda ni confirma. El precio se consulta **solo en Precios y en Ventas**
(lo pidió Javier); Stock abre el producto o lo carga si falta; en el resto solo avisa. Para que una
sección la atienda: `alPasarPistola(fn, ctx.senal)`; si `fn` devuelve `false`, sigue el anterior. Para
pedir un código usar `leerCodigo()` de `components/lector.js`, no la cámara directo. Hay para
reusar `fichaPrecio()` y `contenidoProducto()` de `components/producto.js`, `buscarEnListaPorCodigo()` y
el recuadro amarillo `.consulta`.

**Instalable:** `manifest.webmanifest` permite agregarlo a la pantalla de inicio del celular.

### Caja diaria
- Todo cambio va por las funciones `kiosco.caja_*` (rpc); la app no escribe `cajas` ni `caja_ingresos`.
- Lo anotado se guarda primero en el equipo (`periquete:caja:cola` en localStorage) y se sube solo. Cada
  anotación lleva su id: reintentar no duplica.
- Una caja por día y una sola abierta. Antes de las 6 sigue valiendo la de ayer; después avisa que quedó abierta.
- Los **pagos de cuentas corrientes** del día entran solos: se leen de `movimientos` (tipo `pago`), no se copian.
  Lo fiado no suma: no entró plata.
- Una ganancia cargada a mano no se pisa sin preguntar. Las que escribe la caja llevan `datos_origen.caja_id`.
- El importe rechaza 8 cifras seguidas: la pistola nunca puede quedar como plata.

### Ventas
- Pensado para la fila. PC: un solo campo; la pistola suma sola, un nombre busca, un número es un importe
  suelto, Enter agrega y Enter con el campo vacío cobra (con 600 ms de guarda: el Enter de la pistola no cobra).
  Lo que no lleva código son botones: por unidad un toque, por peso se abren gramos e importe.
- **Por peso** (`components/teclado.js`): sin gramos, la plata dice cuántos son ("$2000 de jamón"); con los
  gramos puestos, el importe es lo que se cobra y se puede redondear sin tocar el peso (lo pidió Javi).
- `kiosco.venta_guardar` y `venta_anular` son lo único que escribe `ventas`. Lo cobrado entra a la caja del día
  **una sola vez**, con el mismo id de la venta; no hay que anotarlo en Caja. Lo que va a cuenta es un `cargo`
  en `movimientos` y entra a la caja recién cuando se paga. Sin caja abierta, se abre sola.
- Sin internet se sigue vendiendo: va a la misma cola de la caja (`periquete:caja:cola`), en orden.
- El stock baja solo donde había cantidad cargada, no en lo que va por peso, y nunca queda negativo ni frena.
- La venta en curso y las que están en espera viven en el equipo (`periquete:venta`).
- El ticket dice que no es factura. No poner dirección, CUIT ni teléfono que Javi no haya dado.
- Necesita la migración `20270102050000`, que va **antes** que la pantalla. Cuentas: `js/utils/venta.js`.

### Modelo de datos clave
- **`ventas`**: id (lo pone el equipo), hecha_en, total, renglones (jsonb), cliente_id, descontado, anulada_en.
- **`cajas`**: fecha (única), abierta_en, cerrada_en, total. **`caja_ingresos`**: caja_id, monto, anotado_en, anulado_en.
- **`productos`**: nombre, marca, detalle, precio, **cantidad** (stock), **por_peso** (el precio es del kilo),
  codigo_barras, rubro, **tiene_vencimiento** (bool), fecha_vencimiento, creado_por, fecha_creacion.
  (Modelo viejo `perecedero`/`tipo_vencimiento`/`clasificacion_*` quedó OBSOLETO; el código tiene
  compatibilidad para leer datos viejos.)
- **`clientes`**: nombre, telefono, notas, archivado, creado_por, fecha_creacion.
- **`movimientos`** (cuenta corriente): cliente_id, tipo (`cargo`|`pago`), monto, detalle, fecha,
  medio (`efectivo`|`transferencia`), corregido_en y monto_original (los pone la base), ...
- **`notas`** (pizarra): cliente_id, texto, hecho (bool), ...
- **Saldo** del cliente = Σ cargos − Σ pagos. Positivo = debe.

## 5. Diseño / marca

- Los colores salen del logo: **negro, rojo y amarillo**. El amarillo se reserva para lo que hay que
  mirar primero: el botón de escanear, lo que entró hoy y el **cartel del precio**.
- Títulos y números en Barlow Condensed (copia local); el resto, la letra del celular.
- **PC (desde 900 px):** todo está en el bloque "PANTALLA DE PC" al final de `css/estilos.css`, con
  medidas en `rem` porque la letra crece con la ventana. El celular no usa nada de ese bloque. Lo que
  va en un solo lado lleva `solo-pc` o `solo-celular`. Una tarjeta nueva del Inicio es un `.panel`.
- Íconos de línea en `js/nucleo/iconos.js`. No usar emojis en la pantalla.
- Los estados de vencimiento (`.estado-*`) siempre llevan texto, no solo color.

## 6. Convenciones al programar

- **Seguridad XSS:** SIEMPRE usar `escaparHTML()` (de `js/utils/html.js`) al meter datos del usuario en `innerHTML`.
- **Rubros:** lista fija en `js/utils/rubros.js` (15 rubros). Usarla, no inventar.
- **Formato:** `js/utils/format.js` (formatearMoneda, montoEditable, parsearMonto, hoyISO, fechaLegible).
- **Dentro de una vista** buscar elementos con `ctx.$("id")`, no con `document.getElementById`.
- **Confirmar y avisar** con `preguntar()` y `avisar()` de `nucleo/avisos.js`; errores con `textoError()`.
- **Nueva sección:** archivo en `js/vistas/`, entrada en `SECCIONES` de `js/app.js` y copiar una
  página de `/pages`. Con `barra: n` aparece en la barra de abajo del celular.

## 7. Historia / decisiones importantes

- **Se eliminó toda la IA** (foto/Gemini y clasificación automática de rubro/perecedero). La clave de
  Gemini se quedó sin crédito (recarga mínima USD 25 en Argentina) y Javier no quiso pagar. El alta es
  manual. En dic/2026 lo volvió a confirmar: nada que cueste plata; la carga va por código de barras.
  Se borraron `api/*`, `api-auth.mjs`, `ia.service.js`, `clasificador-local.js`, etc.
- Las reglas estrictas viejas bloqueaban módulos nuevos → se pasó a **reglas simples** (auth-required).

## 8. Ideas / pendientes (para retomar)

- Límite de fiado por cliente (avisar si se pasa).
- Exportar/compartir lista de deudores.
- Sumar las novedades pendientes (pizarra) al mensaje de WhatsApp.
- Cambiar el favicon por el logo redondo (opcional).
- Logo con **fondo transparente** (queda mejor sobre la barra roja).

## 9. Memoria adicional

Hay memoria persistente del asistente en `~/.claude/projects/.../memory/` (MEMORY.md + archivos):
`proyecto-el-periquete`, `usuario-javier-no-tecnico`, `ia-clasificacion-local`, `plan-carga-manual`.
Mantener ambos (este CLAUDE.md y esa memoria) actualizados al cerrar sesiones largas.
