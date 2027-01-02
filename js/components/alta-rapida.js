// =============================================================
//  COMPONENTE CARGA RÁPIDA DE PRODUCTOS
// -------------------------------------------------------------
//  Escaneás → se busca el nombre en el catálogo gratuito →
//  ponés el precio → guardás y pasás al siguiente.
//  Todo en una sola pantalla. Lo usan Inventario y Precios.
// =============================================================

import { agregarProducto, buscarEnListaPorCodigo } from "../services/productos.service.js";
import { buscarPorCodigoBarras } from "../services/catalogo.service.js";
import { leerCodigo } from "./lector.js";
import { opcionesRubro } from "./producto.js";
import { alVolver } from "../nucleo/capa.js";
import { alPasarPistola } from "../nucleo/pistola.js";
import { avisar, preguntar, textoError } from "../nucleo/avisos.js";
import { icono } from "../nucleo/iconos.js";
import { formatearMoneda, parsearMonto } from "../utils/format.js";
import { mismoCodigo } from "../utils/codigos.js";
import { escaparHTML } from "../utils/html.js";

// Al cargar una góndola suele repetirse el rubro: recordamos el último.
let ultimoRubro = "";

/**
 * Formulario de un producto nuevo.
 * @returns {Promise<{producto: object, seguir: boolean}|null>} null si se cierra sin guardar.
 */
export function cargarProducto({ codigo = "", uid }) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay abierto";
    overlay.innerHTML = `
      <div class="modal-card carga-rapida" role="dialog" aria-modal="true" aria-label="Cargar producto">
        <div class="modal-header">
          <h2 class="modal-titulo">Cargar producto</h2>
          <button type="button" class="modal-cerrar" data-accion="cerrar" aria-label="Cerrar">${icono("cerrar")}</button>
        </div>
        <div class="carga-codigo">${codigo ? `Código ${escaparHTML(codigo)}` : "Sin código de barras"}</div>
        <div class="carga-estado" role="status"></div>
        <form novalidate>
          <div class="campo">
            <label for="crNombre">Producto</label>
            <input type="text" id="crNombre" maxlength="100" autocomplete="off" placeholder="Ej: Gaseosa cola" />
          </div>
          <div class="dos">
            <div class="campo">
              <label for="crMarca">Marca <span class="opcional">(opcional)</span></label>
              <input type="text" id="crMarca" maxlength="80" autocomplete="off" />
            </div>
            <div class="campo">
              <label for="crDetalle">Tamaño <span class="opcional">(opcional)</span></label>
              <input type="text" id="crDetalle" maxlength="100" autocomplete="off" placeholder="Ej: 1,5 L" />
            </div>
          </div>
          <div class="campo">
            <label for="crPrecio">Precio de venta</label>
            <div class="money-input">
              <span class="money-symbol">$</span>
              <input type="text" id="crPrecio" inputmode="decimal" autocomplete="off" placeholder="0" />
            </div>
          </div>
          <div class="dos">
            <div class="campo">
              <label for="crRubro">Rubro</label>
              <select id="crRubro">
                <option value="">Elegí...</option>
                ${opcionesRubro()}
              </select>
            </div>
            <div class="campo">
              <label for="crCantidad">Cantidad</label>
              <input type="number" id="crCantidad" inputmode="numeric" min="0" step="1" placeholder="0" />
            </div>
          </div>
          <div class="campo">
            <label class="casilla">
              <input type="checkbox" id="crVence" />
              <span>Tiene fecha de vencimiento</span>
            </label>
            <input type="date" id="crFecha" aria-label="Fecha de vencimiento" hidden />
          </div>
          <div class="message" role="alert"></div>
          <div class="modal-acciones">
            <button type="submit" class="btn btn-principal btn-grande" data-seguir="si">Guardar y escanear otro</button>
            <button type="submit" class="btn btn-suave" data-seguir="no">Guardar y terminar</button>
          </div>
        </form>
      </div>`;
    document.body.appendChild(overlay);

    const $ = (sel) => overlay.querySelector(sel);
    const estado = $(".carga-estado");
    const msg = $(".message");
    const nombre = $("#crNombre");
    const marca = $("#crMarca");
    const detalle = $("#crDetalle");
    const precio = $("#crPrecio");
    const rubro = $("#crRubro");
    const cantidad = $("#crCantidad");
    const vence = $("#crVence");
    const fecha = $("#crFecha");
    const botones = overlay.querySelectorAll('button[type="submit"]');
    let guardando = false;
    let cerrado = false;

    function cerrar(resultado) {
      if (cerrado) return;
      cerrado = true;
      soltar();
      soltarPistola();
      document.body.classList.remove("con-capa");
      overlay.remove();
      resolve(resultado);
    }
    function mostrarError(texto, campo) {
      msg.textContent = texto;
      msg.className = "message message-error";
      campo?.focus();
    }

    rubro.value = ultimoRubro;
    async function intentarCerrar() {
      const escribio = nombre.value.trim() && precio.value.trim();
      const salir = !guardando
        && (!escribio || await preguntar("¿Salir sin guardar este producto?", { aceptar: "Salir sin guardar", cancelar: "Seguir", peligro: true }));
      if (salir) cerrar(null);
      else if (!cerrado) { soltar(); soltar = alVolver(intentarCerrar); }
    }
    let soltar = alVolver(intentarCerrar);
    // Otro código con este a medio cargar: no se pierde ni se guarda nada.
    const soltarPistola = alPasarPistola((otro) => {
      if (!mismoCodigo(otro, codigo)) avisar("Primero guardá este producto y después pasá el otro.", "error");
    });
    document.body.classList.add("con-capa");
    $('[data-accion="cerrar"]').addEventListener("click", intentarCerrar);
    vence.addEventListener("change", () => {
      fecha.hidden = !vence.checked;
      if (vence.checked) fecha.focus();
      else fecha.value = "";
    });

    // Completa lo que se pueda desde el catálogo, sin pisar lo ya escrito.
    async function completar() {
      if (!codigo) { nombre.focus(); return; }
      estado.innerHTML = `<span class="spinner"></span> Buscando el producto...`;
      const r = await buscarPorCodigoBarras(codigo);
      if (cerrado) return;
      if (!r) {
        estado.textContent = "No está en el catálogo gratuito. Escribí el nombre y el precio.";
        if (!overlay.contains(document.activeElement) || document.activeElement === document.body) nombre.focus();
        return;
      }
      if (!nombre.value.trim()) nombre.value = r.nombre;
      if (!marca.value.trim()) marca.value = r.marca;
      if (!detalle.value.trim()) detalle.value = r.detalle;
      if (r.rubro && rubro.value === ultimoRubro) rubro.value = r.rubro;
      estado.textContent = "Lo encontré. Fijate que esté bien y poné el precio.";
      estado.classList.add("ok");
      (nombre.value ? precio : nombre).focus();
    }

    $("form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (guardando) return;
      const seguir = e.submitter?.dataset.seguir !== "no";
      const monto = parsearMonto(precio.value);
      const unidades = Number(cantidad.value);
      if (!nombre.value.trim()) return mostrarError("Escribí el nombre del producto.", nombre);
      if (isNaN(monto) || monto <= 0) return mostrarError("Poné el precio.", precio);
      if (!rubro.value) return mostrarError("Elegí el rubro.", rubro);
      if (isNaN(unidades) || unidades < 0) return mostrarError("Poné una cantidad válida.", cantidad);
      if (vence.checked && !fecha.value) return mostrarError("Poné la fecha de vencimiento.", fecha);

      guardando = true;
      botones.forEach((b) => (b.disabled = true));
      msg.className = "message";
      msg.textContent = "Guardando...";
      try {
        const producto = await agregarProducto({
          nombre: nombre.value,
          marca: marca.value,
          detalle: detalle.value,
          precio: monto,
          cantidad: unidades,
          codigo_barras: codigo,
          rubro: rubro.value,
          tiene_vencimiento: vence.checked,
          fecha_vencimiento: fecha.value,
          uid,
        });
        ultimoRubro = rubro.value;
        cerrar({ producto, seguir });
      } catch (err) {
        console.error("Error guardando producto:", err);
        guardando = false;
        botones.forEach((b) => (b.disabled = false));
        mostrarError(textoError(err));
      }
    });

    completar();
  });
}

/**
 * Carga varios productos seguidos: escanear → precio → guardar → escanear...
 * Avisa por `alGuardar` después de cada uno. Termina al cerrar el lector.
 */
export async function cargarEscaneando({ productos, uid, alGuardar, codigo = null }) {
  const lista = [...productos];
  let aviso = "";
  let actual = codigo;
  for (;;) {
    actual ??= await leerCodigo({ titulo: "Escaneá el producto a cargar", aviso });
    if (!actual) return;
    const [yaEsta] = buscarEnListaPorCodigo(lista, actual);
    if (yaEsta) {
      aviso = `Ya lo tenés: ${yaEsta.nombre}, ${formatearMoneda(yaEsta.precio)}. Escaneá otro.`;
      actual = null;
      continue;
    }
    const r = await cargarProducto({ codigo: actual, uid });
    if (!r) return;
    lista.push(r.producto);
    alGuardar?.(r.producto);
    if (!r.seguir) return;
    aviso = `Guardado: ${r.producto.nombre}, ${formatearMoneda(r.producto.precio)}. Escaneá el siguiente.`;
    actual = null;
  }
}
