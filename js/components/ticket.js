// =============================================================
//  TICKET NO FISCAL
// -------------------------------------------------------------
//  Se ve en pantalla, se imprime desde el navegador en rollo de
//  58 u 80 mm, o se comparte como imagen (WhatsApp) sin papel.
//  El ancho elegido queda guardado en cada equipo.
// =============================================================

import { icono } from "../nucleo/iconos.js";
import { avisar } from "../nucleo/avisos.js";
import { formatearMoneda } from "../utils/format.js";
import { codigoTicket, textoCantidad } from "../utils/venta.js";
import { escaparHTML } from "../utils/html.js";

const CLAVE_ANCHO = "periquete:ticket:ancho";
// Papel y lo que de verdad imprime el cabezal, en milímetros.
const PAPELES = { 58: 48, 80: 72 };
const LOGO = new URL("../../assets/logo.webp", import.meta.url).href;
const AVISO_FISCAL = "No válido como factura";
const GRACIAS = "¡Gracias por su compra!";

export const anchoTicket = () => (localStorage.getItem(CLAVE_ANCHO) === "80" ? 80 : 58);
export const elegirAncho = (mm) => localStorage.setItem(CLAVE_ANCHO, String(mm));

const cuando = (iso) => new Date(iso).toLocaleString("es-AR", {
  day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
}).replace(",", "");

export const ticketHTML = (venta, cliente = "") => `
  <article class="ticket" data-ancho="${anchoTicket()}">
    <img src="${LOGO}" alt="Kiosco El Periquete" />
    <p class="ticket-dato"><span>${cuando(venta.hecha_en)}</span><span>Ticket ${codigoTicket(venta.id)}</span></p>
    <ul>${venta.renglones.map((r) => `
      <li><span>${escaparHTML(r.nombre)}</span><b>${formatearMoneda(r.importe)}</b>
        ${textoCantidad(r) ? `<small>${textoCantidad(r)}</small>` : ""}</li>`).join("")}</ul>
    <p class="ticket-total"><span>TOTAL</span><b>${formatearMoneda(venta.total)}</b></p>
    ${cliente ? `<p class="ticket-cuenta">A la cuenta de ${escaparHTML(cliente)}</p>` : ""}
    ${venta.anulada_en ? '<p class="ticket-cuenta">ANULADO</p>' : ""}
    <p class="ticket-fiscal">${AVISO_FISCAL}</p>
    <p>${GRACIAS}</p>
  </article>`;

/** Abre la impresión del navegador. La página mide lo mismo que el ticket. */
export async function imprimirTicket(venta, cliente) {
  document.querySelector(".ticket-papel")?.remove();
  const papel = document.createElement("div");
  papel.className = "ticket-papel";
  papel.innerHTML = ticketHTML(venta, cliente);
  document.body.appendChild(papel);
  await papel.querySelector("img").decode().catch(() => {});
  await document.fonts?.ready;
  const ancho = anchoTicket();
  const alto = Math.ceil((papel.offsetHeight * 25.4) / 96) + 4;
  const hoja = document.createElement("style");
  hoja.textContent = `@page { size: ${ancho}mm ${Math.max(alto, ancho + 1)}mm; margin: 0 ${(ancho - PAPELES[ancho]) / 2}mm; }`;
  papel.appendChild(hoja);
  window.addEventListener("afterprint", () => papel.remove(), { once: true });
  window.print();
}

/** El ticket como imagen, para mandarlo sin papel. */
async function dibujarTicket(venta, cliente) {
  const logo = new Image();
  logo.src = LOGO;
  await Promise.all([logo.decode(), document.fonts.load('800 50px "Barlow Condensed"')]);
  const ANCHO = 720, BORDE = 44, util = ANCHO - BORDE * 2;
  const lienzo = document.createElement("canvas");
  const c = lienzo.getContext("2d");
  const letra = (px, peso = 400) => { c.font = `${peso} ${px}px system-ui, sans-serif`; };
  const cifra = (px) => { c.font = `800 ${px}px "Barlow Condensed", sans-serif`; };

  function partir(texto, ancho) { // en renglones que entren
    const lineas = [""];
    for (const palabra of texto.split(" ")) {
      const junta = `${lineas.at(-1)} ${palabra}`.trim();
      if (c.measureText(junta).width <= ancho || !lineas.at(-1)) lineas[lineas.length - 1] = junta;
      else lineas.push(palabra);
    }
    return lineas;
  }
  // Se recorre dos veces: la primera mide el alto, la segunda dibuja.
  function recorrer(dibuja) {
    const escribir = (texto, x, y, lado = "left") => { c.textAlign = lado; if (dibuja) c.fillText(texto, x, y); };
    const raya = (y) => { if (dibuja) c.fillRect(BORDE, y, util, 2); };
    let y = 30;
    // El logo es un círculo con aire arriba y abajo: se usa la franja del dibujo.
    const { naturalWidth: w, naturalHeight: h } = logo;
    if (dibuja) c.drawImage(logo, 0, h * 0.23, w, h * 0.5, (ANCHO - 400) / 2, y, 400, 200);
    y += 200 + 50;
    letra(28);
    escribir(cuando(venta.hecha_en), BORDE, y);
    escribir(`Ticket ${codigoTicket(venta.id)}`, ANCHO - BORDE, y, "right");
    raya(y += 22);
    for (const r of venta.renglones) {
      y += 54;
      cifra(44);
      const monto = formatearMoneda(r.importe);
      const libre = util - c.measureText(monto).width - 24;
      escribir(monto, ANCHO - BORDE, y, "right");
      letra(34, 600);
      partir(r.nombre, libre).forEach((linea, i) => { if (i) y += 42; escribir(linea, BORDE, y); });
      if (textoCantidad(r)) { letra(27); for (const linea of partir(textoCantidad(r), util)) escribir(linea, BORDE, y += 38); }
    }
    raya(y += 30);
    letra(40, 700);
    escribir("TOTAL", BORDE, y += 76);
    cifra(84);
    escribir(formatearMoneda(venta.total), ANCHO - BORDE, y + 6, "right");
    letra(30, 600);
    y += 20;
    if (cliente) escribir(`A la cuenta de ${cliente}`, ANCHO / 2, y += 44, "center");
    if (venta.anulada_en) escribir("ANULADO", ANCHO / 2, y += 44, "center");
    escribir(AVISO_FISCAL, ANCHO / 2, y += 52, "center");
    letra(30);
    escribir(GRACIAS, ANCHO / 2, y += 44, "center");
    return y + 44;
  }
  lienzo.width = ANCHO;
  lienzo.height = recorrer(false);
  c.fillStyle = "#fff";
  c.fillRect(0, 0, lienzo.width, lienzo.height);
  c.fillStyle = "#000";
  recorrer(true);
  return new Promise((listo) => lienzo.toBlob(listo, "image/png"));
}

/** Menú de compartir del equipo; donde no hay, se descarga. */
export async function compartirTicket(venta, cliente) {
  const nombre = `Ticket ${codigoTicket(venta.id)}.png`;
  const archivo = new File([await dibujarTicket(venta, cliente)], nombre, { type: "image/png" });
  if (navigator.canShare?.({ files: [archivo] })) {
    await navigator.share({ files: [archivo] }).catch((e) => { if (e.name !== "AbortError") throw e; });
    return;
  }
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(archivo);
  enlace.download = nombre;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 10000);
  avisar("Guardé el ticket como imagen en Descargas.");
}

/** El ticket con sus botones, para poner dentro de una ventana. */
export const ticketConBotones = (venta, cliente) => `
  <div class="ticket-vista">${ticketHTML(venta, cliente)}</div>
  <div class="ticket-botones">
    <button type="button" class="btn btn-oscuro" data-ticket="imprimir">${icono("imprimir")} Imprimir</button>
    <button type="button" class="btn btn-suave" data-ticket="compartir">${icono("compartir")} Compartir</button>
  </div>
  <div class="ticket-ancho" role="group" aria-label="Ancho del papel">Papel de
    ${Object.keys(PAPELES).map((mm) => `<button type="button" class="chip" data-ancho="${mm}" aria-pressed="${Number(mm) === anchoTicket()}">${mm} mm</button>`).join("")}</div>`;
