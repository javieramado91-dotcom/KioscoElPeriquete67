// Ganancia de los últimos días, una barra por día (Inicio y Cargar ganancia en la PC).

import { formatearMoneda, hoyISO } from "../utils/format.js";

function nombreDia(iso) {
  const texto = new Date(iso + "T00:00:00").toLocaleDateString("es-AR", { weekday: "short" }).replace(".", "");
  return `${texto.charAt(0).toUpperCase()}${texto.slice(1)} ${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}`;
}

/** HTML con los últimos `cuantos` días, de hoy para atrás. */
export function ultimosDias(ganancias, cuantos) {
  const montos = new Map(ganancias.map((g) => [g.fecha, g.monto]));
  const hoy = hoyISO();
  const dias = Array.from({ length: cuantos }, (_, i) => {
    const d = new Date(hoy + "T12:00:00");
    d.setDate(d.getDate() - i);
    return d.toISOString().slice(0, 10);
  });
  const mayor = Math.max(...dias.map((d) => montos.get(d) || 0), 1);
  return `<ul class="dias">${dias.map((d) => {
    const monto = montos.get(d);
    return `
      <li class="${d === hoy ? "dia-hoy" : ""}">
        <span>${d === hoy ? "Hoy" : nombreDia(d)}</span>
        <i><b style="width:${Math.round(((monto || 0) / mayor) * 100)}%"></b></i>
        ${monto == null ? "<em>sin cargar</em>" : `<strong class="cifra">${formatearMoneda(monto)}</strong>`}
      </li>`;
  }).join("")}</ul>`;
}
