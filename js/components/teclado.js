// =============================================================
//  TECLADO DE VENTA
// -------------------------------------------------------------
//  Una ventana con uno o dos números y, en el celular, teclas
//  grandes propias (el teclado del sistema tapa media pantalla).
//  En la PC se escribe con el teclado: Tab cambia de campo y
//  Enter acepta.
//
//    pesar(producto)          gramos o plata. Con el peso puesto, la plata es el
//                             importe final: se redondea y el peso no cambia
//    pedirImporte()           un importe suelto
//    editarRenglon(renglon)   cantidad o peso, y precio
//
//  Devuelven una promesa: el resultado, o null si se cierra.
// =============================================================

import { icono } from "../nucleo/iconos.js";
import { alVolver, hayCapa } from "../nucleo/capa.js";
import { avisar, preguntar } from "../nucleo/avisos.js";
import { alPasarPistola } from "../nucleo/pistola.js";
import { leerImporte } from "../utils/caja.js";
import { formatearMoneda, montoEditable } from "../utils/format.js";
import { gramosPor, importeDe, leerPeso, redondeos, renglonDe, renglonSuelto, textoPeso } from "../utils/venta.js";
import { escaparHTML } from "../utils/html.js";

const RARO = 300000; // un importe suelto de acá para arriba suele ser un cero de más
const ATAJOS = [100, 150, 200, 250, 500, 1000];
const conTeclado = matchMedia("(pointer: fine)");

/**
 * campos: [{ id, rotulo, valor, signo, tecla }]  tecla: la de abajo a la izquierda ("," o "00")
 * calcular(id, valores) -> { otros, boton, resultado, error, pista, detalle, redondeos }
 *   otros: lo que cambia en los demás campos; sin resultado no se puede aceptar.
 *   redondeos: renglones que se aceptan con un toque, al lado de la pista.
 */
function pedirNumeros({ titulo, sub = "", campos, atajos = "", extra = "", calcular, alAbrir }) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay abierto";
    overlay.innerHTML = `
      <form class="modal-card teclado" role="dialog" aria-modal="true" aria-label="${escaparHTML(titulo)}" novalidate>
        <div class="modal-header">
          <div><h2 class="modal-titulo">${escaparHTML(titulo)}</h2><p class="suave">${sub}</p></div>
          <button type="button" class="modal-cerrar" data-accion="cerrar" aria-label="Cerrar">${icono("cerrar")}</button>
        </div>
        ${atajos ? `<div class="teclado-atajos">${atajos}</div>` : ""}
        <div class="teclado-campos">
          ${campos.map((c) => `
            <label class="teclado-campo"><span>${c.rotulo}</span>
              <span class="money-input">${c.signo ? `<span class="money-symbol">${c.signo}</span>` : ""}
                <input type="text" id="t-${c.id}" data-campo="${c.id}" inputmode="${conTeclado.matches ? "decimal" : "none"}" autocomplete="off" placeholder="0" value="${escaparHTML(c.valor ?? "")}" /></span></label>`).join("")}
        </div>
        <div class="teclado-pista"><p role="status"></p><span class="teclado-redondeos"></span></div>
        ${conTeclado.matches ? "" : `<div class="teclas">
          ${["1", "2", "3", "4", "5", "6", "7", "8", "9", "extra", "0", "borrar"].map((t) => `
            <button type="button" data-tecla="${t}"${t === "borrar" ? ' aria-label="Borrar"' : ""}>${t === "borrar" ? "⌫" : t === "extra" ? "" : t}</button>`).join("")}
        </div>`}
        ${extra}
        <button type="submit" class="btn btn-grande btn-anotar"></button>
      </form>`;
    document.body.appendChild(overlay);
    document.body.classList.add("con-capa");

    const form = overlay.querySelector("form");
    const pista = overlay.querySelector(".teclado-pista");
    const redondeos = overlay.querySelector(".teclado-redondeos");
    const aceptar = overlay.querySelector('[type="submit"]');
    const input = (id) => overlay.querySelector(`[data-campo="${id}"]`);
    let activo = campos[0].id;
    let fresco = true; // la primera tecla reemplaza lo que había
    let actual = {};

    function cerrar(resultado) {
      soltarPistola();
      soltar();
      overlay.remove();
      if (!hayCapa()) document.body.classList.remove("con-capa");
      resolve(resultado);
    }
    const soltar = alVolver(() => cerrar(null));
    const soltarPistola = alPasarPistola(() => avisar("Primero terminá con este y después pasá el otro.", "error"));

    function actualizar(id = activo) {
      const valores = Object.fromEntries(campos.map((c) => [c.id, input(c.id).value]));
      actual = calcular(id, valores);
      for (const [otro, valor] of Object.entries(actual.otros || {})) input(otro).value = valor;
      aceptar.innerHTML = actual.boton || "Agregar";
      aceptar.disabled = !actual.resultado;
      pista.firstElementChild.innerHTML = `${escaparHTML(actual.error || actual.pista || "")}${actual.detalle ? `<small>${escaparHTML(actual.detalle)}</small>` : ""}`;
      redondeos.innerHTML = (actual.redondeos || []).map((r) => `<button type="button" class="chip" data-listo="${escaparHTML(JSON.stringify(r))}">${formatearMoneda(r.importe)}</button>`).join("");
      pista.classList.toggle("mal", Boolean(actual.error));
    }
    function activar(id, seleccionar = true) {
      activo = id;
      fresco = true;
      for (const c of campos) input(c.id).closest(".teclado-campo").classList.toggle("activo", c.id === id);
      const libre = overlay.querySelector('[data-tecla="extra"]');
      if (libre) libre.textContent = campos.find((c) => c.id === id).tecla;
      if (seleccionar) input(id).select();
    }

    overlay.addEventListener("focusin", (e) => { if (e.target.dataset.campo) activar(e.target.dataset.campo); });
    overlay.addEventListener("input", (e) => { if (e.target.dataset.campo) actualizar(e.target.dataset.campo); });
    overlay.addEventListener("pointerdown", (e) => { if (e.target.closest(".teclas")) e.preventDefault(); }); // no quita el foco
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) return cerrar(null);
      const boton = e.target.closest("button");
      if (boton?.dataset.accion === "cerrar") return cerrar(null);
      if (boton?.dataset.listo) return cerrar(JSON.parse(boton.dataset.listo));
      const tecla = boton?.dataset.tecla;
      if (!tecla) return;
      const campo = input(activo);
      const antes = fresco ? "" : campo.value;
      fresco = false;
      campo.value = tecla === "borrar" ? antes.slice(0, -1) : antes + (tecla === "extra" ? boton.textContent : tecla);
      actualizar();
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const { resultado, confirmar } = actual;
      if (!resultado) return input(activo).focus();
      if (confirmar && !(await preguntar(confirmar, { aceptar: "Sí, agregar", cancelar: "Corregir" }))) return input(activo).focus();
      cerrar({ ...resultado, fijar: overlay.querySelector("#t-fijar")?.checked ?? false });
    });

    alAbrir?.(overlay);
    actualizar();
    input(activo).focus();
  });
}

const GRAMOS = { id: "gramos", rotulo: "Peso <small>gramos</small>", tecla: "," };
const PESOS = { id: "pesos", rotulo: "Importe final", signo: "$", tecla: "00" };

/**
 * Gramos y pesos de un producto por kilo. Manda lo que se escribió primero:
 * sin peso, la plata dice cuántos gramos son ("$2000 de jamón"); con el peso
 * puesto, la plata es lo que se cobra y el peso queda como salió de la balanza.
 */
function calcularPeso(producto, accion, pesado = null) {
  return (id, { gramos, pesos }) => {
    if (id === "gramos") {
      const g = leerPeso(gramos);
      pesado = null;
      if (!gramos) return { otros: { pesos: "" }, boton: accion, detalle: "Poné los gramos, el importe o los dos" };
      if (Number.isNaN(g)) return { otros: { pesos: "" }, boton: accion, error: "Escribí el peso así: 250 o 0,250" };
      const renglon = renglonDe(producto, g);
      if (!renglon.importe) return { otros: { pesos: "" }, boton: accion };
      pesado = g;
      const redondos = redondeos(renglon.importe).map((monto) => renglonDe(producto, g, monto));
      return {
        otros: { pesos: montoEditable(renglon.importe) },
        pista: `Son ${textoPeso(g)}`, detalle: redondos.length ? "Redondear a" : "", redondeos: redondos,
        boton: `${accion} ${formatearMoneda(renglon.importe)}`, resultado: renglon,
      };
    }
    const { monto, error } = leerImporte(pesos);
    if (pesado) {
      const pista = `Son ${textoPeso(pesado)}`;
      const exacto = renglonDe(producto, pesado).importe;
      if (!monto) return { boton: accion, error, pista, detalle: `A ${formatearMoneda(exacto)}` };
      return { pista, detalle: monto === exacto ? "" : `Daba ${formatearMoneda(exacto)}`, boton: `${accion} ${formatearMoneda(monto)}`, resultado: renglonDe(producto, pesado, monto) };
    }
    const g = monto ? gramosPor(monto, producto.precio) : 0;
    if (!g) return { otros: { gramos: "" }, boton: accion, error };
    return { otros: { gramos: String(g) }, pista: `Son ${textoPeso(g)}`, boton: `${accion} ${formatearMoneda(monto)}`, resultado: { ...renglonDe(producto, g, monto), por_plata: true } };
  };
}

export function pesar(producto) {
  const atajos = ATAJOS.map((g) => {
    const r = renglonDe(producto, g);
    return `<button type="button" class="chip" data-listo="${escaparHTML(JSON.stringify(r))}">${textoPeso(g)}</button>`;
  }).join("");
  return pedirNumeros({
    titulo: producto.nombre,
    sub: `${formatearMoneda(producto.precio)} el kilo`,
    campos: [GRAMOS, PESOS],
    atajos,
    calcular: calcularPeso(producto, "Agregar"),
  });
}

const preguntaRara = (monto) => (monto >= RARO ? `¿Agrego ${formatearMoneda(monto)}? Es más de lo común.` : null);

export function pedirImporte() {
  return pedirNumeros({
    titulo: "Importe suelto",
    sub: "Para cobrar algo que no está cargado",
    campos: [{ id: "importe", rotulo: "¿Cuánto es?", signo: "$", tecla: "00" }],
    calcular: (_, { importe }) => {
      const { monto, error } = leerImporte(importe);
      if (!monto) return { boton: "Agregar", error };
      return { boton: `Agregar ${formatearMoneda(monto)}`, resultado: renglonSuelto(monto), confirmar: preguntaRara(monto) };
    },
  });
}

/** Resultado: el renglón cambiado (con `fijar` si hay que guardar el precio) o { sacar: true }. */
export function editarRenglon(renglon) {
  const sacar = `<button type="button" class="btn btn-suave btn-borrar" data-listo='{"sacar":true}'>${icono("borrar")} Sacarlo de la venta</button>`;
  if (renglon.por_peso) {
    const igual = { gramos: String(renglon.cantidad), pesos: montoEditable(renglon.importe) };
    const redondos = redondeos(renglon.importe).map((importe) => ({ ...renglon, importe }));
    const paraRedondear = redondos.length ? { pista: "Redondear a", redondeos: redondos } : {};
    const calcular = calcularPeso({ ...renglon, id: renglon.producto_id }, "Dejar en", renglon.por_plata ? null : renglon.cantidad);
    return pedirNumeros({
      titulo: renglon.nombre,
      sub: `${formatearMoneda(renglon.precio)} el kilo`,
      campos: [{ ...GRAMOS, valor: igual.gramos }, { ...PESOS, valor: igual.pesos }],
      extra: sacar,
      calcular: (id, v) => (v.gramos === igual.gramos && v.pesos === igual.pesos // sin tocar, queda como se vendió
        ? { boton: `Dejar en ${formatearMoneda(renglon.importe)}`, resultado: renglon, ...paraRedondear } : calcular(id, v)),
    });
  }
  const fijar = renglon.producto_id
    ? '<label class="casilla" id="t-casilla" hidden><input type="checkbox" id="t-fijar" checked /><span>Guardar este precio para la próxima</span></label>' : "";
  return pedirNumeros({
    titulo: renglon.nombre,
    campos: [
      { id: "cantidad", rotulo: "Cantidad", tecla: "", valor: String(renglon.cantidad) },
      { id: "precio", rotulo: "Precio de cada uno", signo: "$", tecla: "00", valor: montoEditable(renglon.precio) },
    ],
    extra: fijar + sacar,
    calcular: (_, { cantidad, precio }) => {
      const { monto, error } = leerImporte(precio);
      const casilla = document.getElementById("t-casilla");
      if (casilla) casilla.hidden = !monto || monto === renglon.precio;
      if (!/^\d{1,3}$/.test(cantidad.trim()) || !Number(cantidad)) return { boton: "Listo", error: cantidad ? "Poné una cantidad de 1 a 999." : "" };
      if (!monto) return { boton: "Listo", error };
      const nuevo = { ...renglon, cantidad: Number(cantidad), precio: monto };
      nuevo.importe = importeDe(nuevo);
      return { boton: `Dejar en ${formatearMoneda(nuevo.importe)}`, resultado: nuevo };
    },
  });
}
