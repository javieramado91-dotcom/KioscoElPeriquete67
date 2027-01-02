// Cómo se muestra un producto en las listas (Stock y Precios).

import { formatearMoneda } from "../utils/format.js";
import { estadoVencimiento, textoDias } from "../utils/vencimientos.js";
import { escaparHTML } from "../utils/html.js";
import { RUBROS } from "../utils/rubros.js";
import { sinCodigo } from "../services/productos.service.js";

export const descripcion = (p) => [p.marca, p.detalle].filter(Boolean).join(" · ");

export const opcionesRubro = () => RUBROS.map((r) => `<option value="${r}">${r}</option>`).join("");

/** ¿Se controla por vencimiento? (compatible con datos viejos) */
export function controlaVencimiento(p) {
  return p.tiene_vencimiento === true
    || (p.tiene_vencimiento == null && (!!p.fecha_vencimiento || p.perecedero === true));
}

/** El cartel de la góndola: nombre y precio enorme. */
export const fichaPrecio = (p) => `
  <article class="ficha-precio">
    <h2>${escaparHTML(p.nombre)}</h2>
    <div class="ficha-cuerpo">
      <p>${escaparHTML(descripcion(p))}</p>
      <div class="ficha-monto cifra">${formatearMoneda(p.precio)}</div>
      <p>${p.por_peso ? "el kilo" : p.cantidad > 0 ? `Quedan ${p.cantidad} en stock` : "Sin stock cargado"}</p>
    </div>
  </article>`;

/** Interior de la fila. `conVencimiento` agrega el estado si vence en 30 días o ya venció. */
export function contenidoProducto(p, { conVencimiento = false } = {}) {
  let vence = "";
  if (conVencimiento && controlaVencimiento(p)) {
    const e = estadoVencimiento(p.fecha_vencimiento);
    if (e.clave !== "ok") vence = `<span class="estado estado-${e.clave}">${textoDias(e.dias)}</span>`;
  }
  const extra = [descripcion(p), p.rubro || "Otros"].filter(Boolean).join(" · ");
  return `
    <div class="fila-texto">
      <strong>${escaparHTML(p.nombre)}</strong>
      <span>${escaparHTML(extra)}</span>
      ${vence}
    </div>
    <div class="fila-numero">
      <strong class="cifra">${formatearMoneda(p.precio)}</strong>
      <span>${p.por_peso ? "el kilo" : p.cantidad > 0 ? `${p.cantidad} u.` : sinCodigo([p]).length ? "cada uno" : "sin stock"}</span>
    </div>`;
}
