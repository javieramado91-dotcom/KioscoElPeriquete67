// =============================================================
//  CAPAS (ventanas que se abren encima de la pantalla)
// -------------------------------------------------------------
//  Hace que el botón "atrás" del celular y la tecla Escape
//  cierren la ventana abierta en lugar de salir de la página.
//
//    const soltar = alVolver(cerrar);  // al abrir
//    soltar();                         // al cerrar
// =============================================================

export function alVolver(cerrar) {
  if ("CloseWatcher" in window) {
    const vigia = new CloseWatcher();
    vigia.onclose = () => cerrar();
    return () => vigia.destroy();
  }
  const alTeclear = (e) => { if (e.key === "Escape") cerrar(); };
  document.addEventListener("keydown", alTeclear);
  return () => document.removeEventListener("keydown", alTeclear);
}

/** ¿Hay alguna ventana, pregunta o cámara abierta encima de la sección? */
export const hayCapa = () => Boolean(document.querySelector(".modal-overlay.abierto, .lector, dialog[open]"));

/** Maneja un `.modal-overlay` que ya está en la página. */
export function crearModal(overlay, { alCerrar } = {}) {
  let soltar = null;
  const modal = {
    abrir() {
      if (soltar) return;
      overlay.classList.add("abierto");
      document.body.classList.add("con-capa");
      soltar = alVolver(modal.cerrar);
    },
    cerrar() {
      if (!soltar) return;
      soltar();
      soltar = null;
      overlay.classList.remove("abierto");
      document.body.classList.remove("con-capa");
      alCerrar?.();
    },
  };
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay || e.target.closest("[data-cerrar]")) modal.cerrar();
  });
  return modal;
}
