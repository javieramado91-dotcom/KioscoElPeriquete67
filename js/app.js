// =============================================================
//  APLICACIÓN
// -------------------------------------------------------------
//  Todas las páginas de /pages cargan este archivo. Arma el
//  marco (barra, menú) una sola vez y cambia de sección sin
//  recargar: solo se reemplaza el contenido.
//
//  Cada sección es un módulo de js/vistas/ que exporta
//  `montar(ctx)`, con:
//    ctx.raiz     elemento donde dibujar
//    ctx.$        ctx.$("id") busca dentro de la sección
//    ctx.user, ctx.perfil, ctx.admin
//    ctx.senal    AbortSignal: se corta al salir de la sección
//    ctx.accion   lo que traía el enlace en data-accion: "escanear",
//                 "sin-codigo", "codigo:779..." (Precios), "cliente:id" (Cuentas)
//                 o "venta:id" (Ventas)
//    ctx.datos    ctx.datos(clave, traer, pintar): muestra lo
//                 guardado al instante y después lo nuevo.
//                 Con un 4º parámetro en true (después de guardar)
//                 espera directamente lo nuevo.
//
//  Para sumar una sección: archivo en js/vistas, una entrada en
//  SECCIONES y su página en /pages (copiar una existente).
// =============================================================

import { abrirSesion, cerrarSesion } from "./nucleo/sesion.js";
import { conDatos } from "./nucleo/datos.js";
import { avisar, preguntar, textoError } from "./nucleo/avisos.js";
import { icono } from "./nucleo/iconos.js";
import { alPasarPistola } from "./nucleo/pistola.js";
import { esAdmin } from "./services/usuarios.service.js";
import { fechaFriendly, hoyISO } from "./utils/format.js";
import { escaparHTML } from "./utils/html.js";

// `barra`: lugar en la barra de abajo del celular (sin número, no aparece).
const SECCIONES = {
  inicio: { titulo: "Inicio", icono: "inicio", barra: 1, cargar: () => import("./vistas/inicio.js") },
  ventas: { titulo: "Ventas", icono: "ventas", barra: 2, cargar: () => import("./vistas/ventas.js") },
  caja: { titulo: "Caja", icono: "caja", barra: 4, cargar: () => import("./vistas/caja.js") },
  precios: { titulo: "Precios", corto: "Escanear", icono: "escanear", barra: 3, cargar: () => import("./vistas/precios.js") },
  inventario: { titulo: "Stock", icono: "stock", barra: 5, cargar: () => import("./vistas/inventario.js") },
  cuentas: { titulo: "Cuentas corrientes", icono: "cuentas", cargar: () => import("./vistas/cuentas.js") },
  vencimientos: { titulo: "Vencimientos", icono: "vencimientos", cargar: () => import("./vistas/vencimientos.js") },
  estadisticas: { titulo: "Estadísticas", icono: "estadisticas", cargar: () => import("./vistas/estadisticas.js") },
  // Para un día en que no se usó la caja: se entra desde ahí, no está en el menú.
  ganancias: { titulo: "Cargar un día a mano", dentroDe: "caja", cargar: () => import("./vistas/ganancias.js") },
};

const app = document.getElementById("app");
const seccionDe = (url) => {
  const id = new URL(url, location.href).pathname.split("/").pop().replace(/\.html$/, "");
  return SECCIONES[id] ? id : "inicio";
};

let sesion = null;
let actual = null; // { id, corte, dia }

// ---------- Marco ----------
function enlace(id, clase) {
  const s = SECCIONES[id];
  const enBarra = clase === "barra-link";
  const accion = enBarra && id === "precios" ? ' data-accion="escanear"' : "";
  return `<a href="${id}.html" class="${clase}" data-seccion="${id}"${accion}>
    ${icono(s.icono)}<span>${enBarra ? s.corto || s.titulo : s.titulo}</span></a>`;
}

function dibujarMarco() {
  const ids = Object.keys(SECCIONES).filter((id) => !SECCIONES[id].dentroDe);
  const deBarra = ids.filter((id) => SECCIONES[id].barra)
    .sort((a, b) => SECCIONES[a].barra - SECCIONES[b].barra);
  app.innerHTML = `
    <header class="encabezado">
      <img src="../assets/logo.webp" alt="" width="40" height="40" class="logo" />
      <h1 id="titulo"></h1>
      <span class="encabezado-fecha" id="fechaHoy"></span>
      <button type="button" class="encabezado-salir" data-salir>${icono("salir")}<span>Salir</span></button>
    </header>
    <aside class="lateral">
      <img src="../assets/logo.webp" alt="Kiosco El Periquete" width="116" height="116" class="logo" />
      <nav aria-label="Secciones">${ids.map((id) => enlace(id, "lateral-link")).join("")}</nav>
      <div class="lateral-pie">
        <span>${escaparHTML(sesion.perfil?.nombre || "Usuario")}</span>
        <button type="button" class="btn btn-suave" data-salir>${icono("salir")} Salir</button>
      </div>
    </aside>
    <main id="content"></main>
    <nav class="barra" aria-label="Secciones">${deBarra.map((id) => enlace(id, "barra-link")).join("")}</nav>`;
}

const ponerFecha = () => {
  document.getElementById("fechaHoy").textContent = fechaFriendly(hoyISO()).replace("Hoy · ", "");
};

// ---------- Cambio de sección ----------
async function mostrar(id, { accion = null, arriba = true } = {}) {
  actual?.corte.abort();
  const corte = new AbortController();
  actual = { id, corte, dia: hoyISO() };
  ponerFecha();

  const seccion = SECCIONES[id];
  document.title = `${seccion.titulo} · El Periquete`;
  document.getElementById("titulo").textContent = seccion.titulo;
  app.querySelectorAll("[data-seccion]").forEach((a) => {
    if (a.dataset.seccion === (seccion.dentroDe || id)) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });

  let vista;
  try {
    vista = await seccion.cargar();
  } catch (error) {
    if (!corte.signal.aborted) sinPantalla(error);
    return;
  }
  if (corte.signal.aborted) return;

  const raiz = document.createElement("div");
  raiz.className = `vista vista-${id}`;
  const ctx = {
    raiz,
    $: (idElemento) => raiz.querySelector(`#${idElemento}`),
    ...sesion,
    admin: esAdmin(sesion.perfil),
    senal: corte.signal,
    accion,
    datos: async (clave, traer, pintar, refrescar = false) => {
      try {
        await conDatos(clave, traer, pintar, { signal: corte.signal, refrescar });
      } catch (error) {
        console.error(`No se pudo traer "${clave}":`, error);
        if (!corte.signal.aborted) avisar("No pude actualizar los datos. " + textoError(error), "error");
      }
    },
  };
  const contenido = document.getElementById("content");
  contenido.replaceChildren(raiz);
  if (arriba) window.scrollTo(0, 0);
  try {
    await vista.montar(ctx);
  } catch (error) {
    if (!corte.signal.aborted) throw error;
  }
}

function sinPantalla(error) {
  console.error(error);
  (document.getElementById("content") || app).innerHTML = `
    <div class="sin-conexion">
      ${icono("sinConexion")}
      <h2>No pude abrir el sistema</h2>
      <p>${escaparHTML(textoError(error))}</p>
      <button type="button" class="btn btn-principal" onclick="location.reload()">${icono("reintentar")} Probar de nuevo</button>
    </div>`;
}

document.addEventListener("click", async (e) => {
  if (e.target.closest("[data-salir]")) {
    if (await preguntar("¿Cerrar la sesión en este equipo?", { aceptar: "Salir" })) cerrarSesion();
    return;
  }
  const a = e.target.closest("a[data-seccion]");
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  const id = a.dataset.seccion;
  const accion = a.dataset.accion || null;
  if (id === actual?.id && !accion) return window.scrollTo({ top: 0, behavior: "smooth" });
  if (id !== actual?.id) history.pushState(null, "", a.href);
  mostrar(id, { accion });
});

window.addEventListener("popstate", () => mostrar(seccionDe(location.href)));

// En la PC la ventana queda abierta de un día para el otro: al volver a
// usarla, la fecha y los números del Inicio tienen que ser los de hoy.
window.addEventListener("focus", () => {
  if (!actual || actual.dia === hoyISO()) return;
  if (actual.id === "inicio") mostrar("inicio");
  else ponerFecha();
});

// ---------- Arranque ----------
try {
  sesion = await abrirSesion();
  dibujarMarco();
  // La pistola vende en Ventas, consulta en Precios y en Stock abre o carga el
  // producto. En el resto no hace nada, pero se avisa para que no desconcierte.
  alPasarPistola(() => avisar("La pistola funciona en Ventas, para cobrar, y en Precios, para consultar."));
  // precios.html?escanear=1: acceso directo del ícono del celular.
  const accion = new URLSearchParams(location.search).has("escanear") ? "escanear" : null;
  if (location.search) history.replaceState(null, "", location.pathname);
  await mostrar(seccionDe(location.href), { accion });
  // Con la primera pantalla lista, bajamos el resto para que cambiar sea inmediato.
  setTimeout(() => Object.values(SECCIONES).forEach((s) => s.cargar().catch(() => {})), 400);
} catch (error) {
  sinPantalla(error);
}
