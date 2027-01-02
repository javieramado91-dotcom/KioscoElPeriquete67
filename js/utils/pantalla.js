// Pantalla grande (PC). El mismo ancho en el que css/estilos.css muestra
// el menú lateral: si cambia uno, cambia el otro.

const consulta = window.matchMedia("(min-width: 900px)");

export const enPC = () => consulta.matches;

/** Ejecuta `hacer` una vez: ya, si es una PC, o cuando la ventana se agranda. */
export function alEstarEnPC(hacer, senal) {
  if (consulta.matches) return hacer();
  consulta.addEventListener("change", hacer, { once: true, signal: senal });
}
