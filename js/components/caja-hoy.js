// La caja en el cuadro negro de Inicio: cuánto va hoy y el botón que toca.
// Si la caja no está disponible, el cuadro muestra la ganancia guardada.

import { icono } from "../nucleo/iconos.js";
import { actualizarCaja, alCambiarCaja, verCaja } from "../services/caja.service.js";
import { situacionCaja } from "../utils/caja.js";
import { formatearMoneda } from "../utils/format.js";

/** Devuelve la función que hay que llamar después de dibujar la ganancia del día. */
export function cajaEnInicio({ tarjeta, monto, boton, senal }) {
  const rotulo = monto.previousElementSibling;
  function pintar() {
    const vista = verCaja();
    if (!vista) return;
    const s = situacionCaja(vista.caja);
    // De madrugada, la de ayer ya cerrada no cuenta como la de hoy.
    const estado = s.estado === "cerrada" && vista.caja.fecha !== s.hoy ? "para_abrir" : s.estado;
    if (estado === "cerrada") { // manda la ganancia guardada
      rotulo.textContent = "Hoy entró";
      return;
    }
    const abierta = estado !== "para_abrir";
    if (abierta) {
      rotulo.textContent = estado === "vencida" ? "Quedó una caja sin cerrar" : "Hoy va";
      monto.textContent = formatearMoneda(vista.total);
      tarjeta.classList.remove("falta");
    }
    boton.hidden = false;
    boton.innerHTML = {
      abierta: `${icono("mas")} Anotar un ingreso`,
      vencida: "Cerrarla y abrir la de hoy",
      para_abrir: `${icono("caja")} Abrir la caja`,
    }[estado];
  }
  alCambiarCaja(pintar, senal);
  actualizarCaja().catch((error) => console.warn("Inicio sin datos de la caja:", error));
  return pintar;
}
