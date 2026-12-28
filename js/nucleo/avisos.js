// Mensajes cortos y preguntas de confirmación, iguales en todo el sistema.

let caja = null;
let reloj = null;

/** Muestra un mensaje unos segundos. tipo: "ok" | "error" */
export function avisar(texto, tipo = "ok") {
  if (!caja) {
    caja = document.createElement("div");
    caja.setAttribute("role", "status");
    document.body.appendChild(caja);
  }
  caja.className = `aviso-flotante ${tipo}`;
  caja.textContent = texto;
  // Reinicia la animación aunque ya hubiera un aviso en pantalla.
  requestAnimationFrame(() => caja.classList.add("visible"));
  clearTimeout(reloj);
  reloj = setTimeout(() => caja.classList.remove("visible"), tipo === "error" ? 6000 : 3500);
}

/** Pregunta antes de un paso importante. Resuelve true si acepta. */
export function preguntar(texto, { aceptar = "Aceptar", cancelar = "Cancelar", peligro = false } = {}) {
  return new Promise((resolve) => {
    const dialogo = document.createElement("dialog");
    dialogo.className = "pregunta";
    dialogo.innerHTML = `
      <p></p>
      <div class="pregunta-botones">
        <button type="button" class="btn btn-suave" value="no"></button>
        <button type="button" class="btn ${peligro ? "btn-peligro" : "btn-principal"}" value="si"></button>
      </div>`;
    dialogo.querySelector("p").textContent = texto;
    dialogo.querySelector('[value="no"]').textContent = cancelar;
    dialogo.querySelector('[value="si"]').textContent = aceptar;
    dialogo.addEventListener("click", (e) => {
      if (e.target.value) dialogo.close(e.target.value);
      else if (e.target === dialogo) dialogo.close("no");
    });
    dialogo.addEventListener("close", () => {
      dialogo.remove();
      resolve(dialogo.returnValue === "si");
    });
    document.body.appendChild(dialogo);
    dialogo.showModal();
  });
}

/** Texto entendible para un error al guardar o borrar. */
export function textoError(error) {
  if (!navigator.onLine || /fetch|network/i.test(error?.message || "")) {
    return "No hay conexión. Fijate el wifi o los datos y probá de nuevo.";
  }
  return "Error: " + (error?.code || error?.message || "desconocido");
}
