import test from "node:test";
import assert from "node:assert/strict";
import { leerImporte, situacionCaja } from "../js/utils/caja.js";

test("lee importes como los escribe una persona", () => {
  assert.deepEqual(leerImporte("1500"), { monto: 1500 });
  assert.deepEqual(leerImporte("$ 1.500"), { monto: 1500 });
  assert.deepEqual(leerImporte("1500,50"), { monto: 1500.5 });
  assert.deepEqual(leerImporte(""), {});
});

test("suma varios productos en el mismo campo", () => {
  assert.deepEqual(leerImporte("1500+800 + 350"), { monto: 2650 });
  assert.deepEqual(leerImporte("1500+"), { monto: 1500 });
  assert.deepEqual(leerImporte("0,10+0,20"), { monto: 0.3 });
});

test("un código de barras nunca queda como plata", () => {
  for (const codigo of ["7790895000997", "77912345", "012345678905", "0123"]) {
    assert.equal(leerImporte(codigo).codigo, true, codigo);
  }
});

test("rechaza lo que no se entiende en vez de adivinar", () => {
  for (const texto of ["1.5.0", "1,2,3", "abc", "-500", "0", "1e5"]) {
    const r = leerImporte(texto);
    assert.equal(r.monto, undefined, texto);
    assert.ok(r.error, texto);
  }
});

const caja = (fecha, cerrada = false) => ({ id: "c", fecha, cerrada_en: cerrada ? `${fecha}T23:30:00-03:00` : null });
const a = (texto) => new Date(texto);

test("sin caja de hoy, hay que abrir", () => {
  assert.equal(situacionCaja(null, a("2027-01-02T09:00")).estado, "para_abrir");
  assert.equal(situacionCaja(caja("2027-01-01", true), a("2027-01-02T09:00")).estado, "para_abrir");
});

test("de madrugada sigue valiendo la de ayer", () => {
  assert.equal(situacionCaja(caja("2027-01-01"), a("2027-01-02T01:26")).estado, "abierta");
  assert.equal(situacionCaja(caja("2027-01-01", true), a("2027-01-02T01:26")).estado, "cerrada");
  assert.equal(situacionCaja(caja("2026-12-31"), a("2027-01-02T01:26")).estado, "vencida");
});

test("si se olvidaron de cerrar, a la mañana avisa", () => {
  const s = situacionCaja(caja("2026-12-31"), a("2027-01-01T08:00"));
  assert.deepEqual(s, { estado: "vencida", hoy: "2027-01-01", ayer: "2026-12-31", madrugada: false });
});

test("la de hoy, abierta o cerrada", () => {
  assert.equal(situacionCaja(caja("2027-01-02"), a("2027-01-02T20:00")).estado, "abierta");
  assert.equal(situacionCaja(caja("2027-01-02", true), a("2027-01-02T23:50")).estado, "cerrada");
});
