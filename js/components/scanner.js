// =============================================================
//  COMPONENTE ESCÁNER DE CÓDIGO DE BARRAS
// -------------------------------------------------------------
//  Abre la cámara a pantalla completa y lee el código solo.
//   - En Android usa el lector propio del celular (rápido).
//   - En los demás, una librería local (js/vendor).
//   - Si la cámara no anda: explica por qué y ofrece sacar una
//     foto del código o escribirlo a mano.
//
//  Uso:
//    const codigo = await escanearCodigo();  // string o null
//
//  Para leer varios seguidos sin cerrar la cámara (Ventas), `alLeer(codigo)`
//  devuelve el texto a mostrar, o null para cerrar y resolver con ese código.
// =============================================================

import { digitoControlValido, limpiarCodigo } from "../utils/codigos.js";
import { alVolver } from "../nucleo/capa.js";
import { alPasarPistola } from "../nucleo/pistola.js";
import { icono } from "../nucleo/iconos.js";

const FORMATOS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"];
const CON_CONTROL = ["ean_13", "ean_8", "upc_a"];
const PAUSA_MS = 90;
const SIN_VERLO_MS = 1200; // el mismo producto vuelve a contar si se lo sacó de la cámara

let detectorPromesa = null;

/** Devuelve un detector listo para usar (propio del celular o librería). */
function obtenerDetector() {
  detectorPromesa ??= crearDetector().catch((error) => {
    detectorPromesa = null; // permite reintentar si falló la descarga
    throw error;
  });
  return detectorPromesa;
}

async function crearDetector() {
  if ("BarcodeDetector" in window) {
    try {
      const soportados = await window.BarcodeDetector.getSupportedFormats();
      if (soportados.includes("ean_13")) {
        return new window.BarcodeDetector({
          formats: FORMATOS.filter((f) => soportados.includes(f)),
        });
      }
    } catch (_) { /* seguimos con la librería */ }
  }
  const { BarcodeDetector, prepareZXingModule } = await import("../vendor/barcode-detector.js");
  prepareZXingModule({
    overrides: {
      locateFile: (archivo, prefijo) =>
        archivo.endsWith(".wasm")
          ? new URL("../vendor/zxing_reader.wasm", import.meta.url).href
          : prefijo + archivo,
    },
  });
  return new BarcodeDetector({ formats: FORMATOS });
}

function lecturaConfiable(r) {
  const codigo = limpiarCodigo(r.rawValue);
  if (!codigo) return null;
  if (CON_CONTROL.includes(r.format) && !digitoControlValido(codigo)) return null;
  return codigo;
}

/** Lee el código desde una foto (archivo de imagen). */
async function leerDeFoto(archivo) {
  const detector = await obtenerDetector();
  const imagen = await createImageBitmap(archivo);
  try {
    // Probamos en tamaño chico y grande: según la foto, anda mejor uno u otro.
    for (const lado of [1280, 2200, 700]) {
      const escala = Math.min(1, lado / Math.max(imagen.width, imagen.height));
      const lienzo = document.createElement("canvas");
      lienzo.width = Math.round(imagen.width * escala);
      lienzo.height = Math.round(imagen.height * escala);
      lienzo.getContext("2d").drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
      for (const r of await detector.detect(lienzo)) {
        const codigo = lecturaConfiable(r);
        if (codigo) return codigo;
      }
    }
    return null;
  } finally {
    imagen.close?.();
  }
}

function explicarError(error) {
  switch (error?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return {
        titulo: "La cámara está bloqueada",
        texto:
          "Tocá el ícono que está al lado de la dirección de la página, entrá en Permisos y activá Cámara. Después tocá “Probar de nuevo”.",
      };
    case "NotFoundError":
    case "OverconstrainedError":
      return {
        titulo: "No encontré una cámara",
        texto: "Este equipo no tiene cámara o no está conectada. Podés escribir el código.",
      };
    case "NotReadableError":
    case "AbortError":
      return {
        titulo: "La cámara está ocupada",
        texto: "Cerrá otras aplicaciones que la estén usando y tocá “Probar de nuevo”.",
      };
    case "SinCamara":
      return {
        titulo: "Este navegador no deja usar la cámara",
        texto: "Abrí el sistema con Chrome y con la dirección que empieza con https.",
      };
    default:
      return {
        titulo: "No se pudo abrir la cámara",
        texto: "Probá de nuevo, sacale una foto al código o escribilo.",
      };
  }
}

function avisar() {
  try { navigator.vibrate?.(60); } catch (_) {}
}

/**
 * Abre el escáner. Resuelve con el código leído, o null si se cierra.
 * @param {{titulo?: string, aviso?: string, alLeer?: (codigo: string) => string|null}} [opciones]
 * @returns {Promise<string|null>}
 */
export function escanearCodigo({ titulo = "Apuntá al código de barras", aviso = "", alLeer = null } = {}) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "lector";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Lector de código de barras");
    overlay.innerHTML = `
      <video class="lector-video" playsinline muted autoplay></video>
      <div class="lector-barra">
        <span class="lector-titulo"></span>
        <button type="button" class="lector-cerrar" data-accion="cerrar" aria-label="Cerrar">${icono("cerrar")}</button>
      </div>
      <div class="lector-marco" aria-hidden="true"><span></span></div>
      <div class="lector-error" hidden>
        <h2></h2>
        <p></p>
        <button type="button" class="btn btn-principal" data-accion="reintentar">Probar de nuevo</button>
      </div>
      <div class="lector-pie">
        <div class="lector-aviso" role="status"></div>
        <form class="lector-manual" hidden>
          <input type="text" inputmode="numeric" autocomplete="off" aria-label="Código de barras" placeholder="Escribí los números" />
          <button type="submit" class="btn btn-principal">Buscar</button>
        </form>
        <div class="lector-opciones">
          <button type="button" data-accion="luz" hidden>${icono("luz")} Luz</button>
          <label>${icono("camara")} Usar una foto<input type="file" accept="image/*" capture="environment" hidden /></label>
          <button type="button" data-accion="escribir">${icono("teclado")} Escribirlo</button>
        </div>
        ${alLeer ? '<button type="button" class="btn btn-grande btn-anotar" data-accion="cerrar">Listo</button>' : ""}
      </div>`;
    document.body.appendChild(overlay);
    document.body.classList.add("con-capa");

    const $ = (sel) => overlay.querySelector(sel);
    const video = $("video");
    const avisoEl = $(".lector-aviso");
    const errorEl = $(".lector-error");
    const formManual = $(".lector-manual");
    const inputManual = $(".lector-manual input");
    const btnLuz = $('[data-accion="luz"]');
    $(".lector-titulo").textContent = titulo;
    avisoEl.textContent = aviso;

    let stream = null;
    let cerrado = false;
    let intento = 0; // cada reintento anula el bucle anterior
    let luz = false;

    function apagarCamara() {
      intento++;
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      video.srcObject = null;
    }

    function cerrar(codigo) {
      if (cerrado) return;
      cerrado = true;
      apagarCamara();
      soltar();
      soltarPistola();
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
      document.body.classList.remove("con-capa");
      overlay.remove();
      if (codigo) avisar();
      resolve(codigo);
    }

    /** Un código leído: se cierra o, si se leen varios seguidos, se avisa y sigue. */
    function leido(codigo) {
      const texto = alLeer?.(codigo);
      if (texto == null) return cerrar(codigo);
      avisar();
      avisoEl.textContent = texto;
      avisoEl.classList.remove("recien");
      requestAnimationFrame(() => avisoEl.classList.add("recien"));
      inputManual.value = "";
    }

    function mostrarError(error) {
      apagarCamara();
      const { titulo: t, texto } = explicarError(error);
      errorEl.querySelector("h2").textContent = t;
      errorEl.querySelector("p").textContent = texto;
      errorEl.hidden = false;
      overlay.classList.add("sin-camara");
      btnLuz.hidden = true;
      console.warn("Cámara:", error?.name, error?.message);
    }

    async function iniciar() {
      apagarCamara();
      const mio = intento;
      errorEl.hidden = true;
      overlay.classList.remove("sin-camara");
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw Object.assign(new Error("getUserMedia no disponible"), { name: "SinCamara" });
        }
        const nuevo = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
        if (cerrado || mio !== intento) {
          nuevo.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = nuevo;
        video.srcObject = stream;
        await video.play();

        const pista = stream.getVideoTracks()[0];
        const puede = pista.getCapabilities?.() || {};
        if (puede.focusMode?.includes("continuous")) {
          pista.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
        }
        luz = false;
        btnLuz.hidden = !puede.torch;

        const detector = await obtenerDetector();
        if (!cerrado && mio === intento) leerEnBucle(detector, mio);
      } catch (error) {
        if (!cerrado && mio === intento) mostrarError(error);
      }
    }

    async function leerEnBucle(detector, mio) {
      let anterior = null;
      let hecho = null; // el último que se contó, mientras siga a la vista
      let vistoEn = 0;
      while (!cerrado && mio === intento) {
        if (video.readyState >= 2) {
          try {
            const lecturas = (await detector.detect(video)).map(lecturaConfiable).filter(Boolean);
            // Pedimos dos lecturas seguidas iguales para no confundir un número.
            const ahora = performance.now();
            if (lecturas.includes(hecho)) vistoEn = ahora;
            else if (ahora - vistoEn > SIN_VERLO_MS) hecho = null;
            if (anterior !== hecho && lecturas.includes(anterior)) {
              hecho = anterior;
              vistoEn = ahora;
              leido(anterior);
              if (cerrado) return;
            }
            anterior = lecturas[0] ?? null;
          } catch (_) { /* un cuadro que no se pudo leer: seguimos */ }
        }
        await new Promise((r) => setTimeout(r, PAUSA_MS));
      }
    }

    function alCambiarVisibilidad() {
      if (document.visibilityState === "visible" && !stream && errorEl.hidden) iniciar();
      else if (document.visibilityState === "hidden" && stream) apagarCamara();
    }
    const soltar = alVolver(() => cerrar(null)); // botón "atrás" del celular
    const soltarPistola = alPasarPistola((codigo) => leido(codigo)); // por si la usa igual
    document.addEventListener("visibilitychange", alCambiarVisibilidad);

    overlay.addEventListener("click", (e) => {
      const accion = e.target.closest("[data-accion]")?.dataset.accion;
      if (accion === "cerrar") cerrar(null);
      if (accion === "reintentar") iniciar();
      if (accion === "escribir") {
        formManual.hidden = !formManual.hidden;
        if (!formManual.hidden) inputManual.focus();
      }
      if (accion === "luz") {
        luz = !luz;
        stream?.getVideoTracks()[0]?.applyConstraints({ advanced: [{ torch: luz }] }).catch(() => {});
        btnLuz.classList.toggle("activo", luz);
      }
    });

    formManual.addEventListener("submit", (e) => {
      e.preventDefault();
      const codigo = limpiarCodigo(inputManual.value);
      if (codigo) leido(codigo);
      else inputManual.focus();
    });

    $('input[type="file"]').addEventListener("change", async (e) => {
      const archivo = e.target.files?.[0];
      e.target.value = "";
      if (!archivo) return;
      avisoEl.textContent = "Leyendo la foto...";
      try {
        const codigo = await leerDeFoto(archivo);
        if (codigo) return leido(codigo);
        avisoEl.textContent = "No pude leer el código en esa foto. Sacala más de cerca, derecha y con luz.";
      } catch (error) {
        console.warn("Foto:", error);
        avisoEl.textContent = "No pude abrir esa foto. Probá con otra o escribí el código.";
      }
    });

    iniciar();
  });
}
