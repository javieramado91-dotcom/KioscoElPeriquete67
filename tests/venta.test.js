import test from "node:test";
import assert from "node:assert/strict";
import {
  codigoTicket, gramosPor, importeDe, leerPeso, renglonDe, renglonSuelto, sumarRenglon,
  redondeos, textoCantidad, textoPeso, totalDe, vueltos,
} from "../js/utils/venta.js";

const jamon = { id: "j", nombre: "Jamón", precio: 12000, por_peso: true };
const alfajor = { id: "a", nombre: "Alfajor", precio: 1200 };
const llano = (t) => t.replace(/\s/g, " ");

test("lee el peso como sale de la balanza o como se dice", () => {
  const casos = { 237: 237, "0,237": 237, "0.237": 237, "1,250": 1250, "1.250": 1250, 1250: 1250, "1,5": 1500, ",5": 500, 2: 2000, 50: 50 };
  for (const [texto, gramos] of Object.entries(casos)) assert.equal(leerPeso(texto), gramos, texto);
});

test("rechaza pesos que no se entienden y códigos de barras", () => {
  for (const t of ["", "0", "0,0", "abc", "1,2,3", "7790895000997", "77912345", "150000", "-5"]) {
    assert.ok(Number.isNaN(leerPeso(t)), t);
  }
});

test("por peso redondea al peso entero", () => {
  assert.equal(importeDe({ por_peso: true, cantidad: 237, precio: 12000 }), 2844);
  assert.equal(importeDe({ por_peso: true, cantidad: 333, precio: 9999 }), 3330);
  assert.equal(importeDe({ por_peso: true, cantidad: 1000, precio: 8750.5 }), 8751);
});

test("vender por plata respeta el monto pedido", () => {
  const gramos = gramosPor(2000, jamon.precio);
  assert.equal(gramos, 167);
  assert.equal(renglonDe(jamon, gramos, 2000).importe, 2000);
});

test("lo mismo por unidad se junta; cada pesada queda aparte", () => {
  let t = sumarRenglon([], renglonDe(alfajor, 1));
  t = sumarRenglon(t, renglonDe(jamon, 200));
  t = sumarRenglon(t, renglonDe(alfajor, 2));
  t = sumarRenglon(t, renglonDe(jamon, 100));
  t = sumarRenglon(t, renglonSuelto(500));
  t = sumarRenglon(t, renglonSuelto(500));
  assert.deepEqual(t.map((r) => [r.nombre, r.cantidad]), [["Jamón", 200], ["Alfajor", 3], ["Jamón", 100], ["Varios", 1], ["Varios", 1]]);
  assert.equal(totalDe(t), 2400 + 3600 + 1200 + 1000);
});

test("un precio cambiado en el medio no se mezcla con el anterior", () => {
  const t = sumarRenglon([renglonDe(alfajor, 1)], renglonDe({ ...alfajor, precio: 1300 }, 1));
  assert.equal(t.length, 2);
});

test("los centavos no arrastran errores", () => {
  const t = Array.from({ length: 10 }, () => renglonSuelto(0.1));
  assert.equal(totalDe(t), 1);
  assert.equal(importeDe({ cantidad: 3, precio: 1.1 }), 3.3);
});

test("vuelto para los billetes que puede dar", () => {
  assert.deepEqual(vueltos(7300), [[8000, 700], [10000, 2700], [20000, 12700]]);
  assert.deepEqual(vueltos(20000), []);
  assert.deepEqual(vueltos(10000), [[20000, 10000]]);
  assert.deepEqual(vueltos(999.5), [[1000, 0.5], [10000, 9000.5], [20000, 19000.5]]);
  assert.deepEqual(vueltos(4220), [[5000, 780], [10000, 5780], [20000, 15780]]);
});

test("redondea el importe y deja el peso como se pesó", () => {
  assert.deepEqual(redondeos(2844), [2800, 2900]);
  assert.deepEqual(redondeos(2800), []);
  assert.deepEqual(redondeos(60), [100]);
  const r = renglonDe(jamon, 237, 2800);
  assert.equal(r.cantidad, 237);
  assert.equal(totalDe([r]), 2800);
  assert.equal(llano(textoCantidad(r)), "237 g a $ 12.000 el kilo, redondeado");
  assert.equal(llano(textoCantidad(renglonDe(jamon, 167, 2000))), "167 g a $ 12.000 el kilo"); // por plata
});

test("textos del renglón", () => {
  assert.equal(textoPeso(1250), "1,25 kg");
  assert.equal(llano(textoCantidad(renglonDe(jamon, 237))), "237 g a $ 12.000 el kilo");
  assert.equal(llano(textoCantidad(renglonDe(alfajor, 2))), "2 × $ 1.200");
  assert.equal(textoCantidad(renglonDe(alfajor, 1)), "");
  assert.equal(codigoTicket("a1b2c3d4-e5f6"), "A1B2C");
});
