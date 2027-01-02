import test from "node:test";
import assert from "node:assert/strict";
import { conSaldo, estadoDeSaldo, normalizar, numeroWhatsApp, sumarImportes } from "../js/utils/cuentas.js";

test("entiende los importes como los escribe la gente", () => {
  const casos = { "1500": 1500, "1.500": 1500, "1500,5": 1500.5, "1.500,50": 1500.5, "1500.50": 1500.5,
    "$ 2.000": 2000, "12.345.678": 12345678, "0,10+0,20": 0.3, "1200+800+350": 2350, "1.200 + 800 +": 2000 };
  for (const [texto, esperado] of Object.entries(casos)) assert.equal(sumarImportes(texto), esperado, texto);
});

test("lo que no se entiende no se adivina", () => {
  for (const t of ["", "+", "abc", "-500", "1,5,0", "1.50.0", "15.0000", "100+x", null, undefined]) {
    assert.ok(Number.isNaN(sumarImportes(t)), String(t));
  }
});

test("el saldo distingue debe, al día y a favor", () => {
  assert.equal(estadoDeSaldo(0.01), "debe");
  assert.equal(estadoDeSaldo(0.1 + 0.2 - 0.3), "aldia");
  assert.equal(estadoDeSaldo(-200), "favor");
});

test("el historial arrastra el saldo hacia atrás", () => {
  const filas = conSaldo([{ tipo: "pago", monto: 3000 }, { tipo: "cargo", monto: 0.2 }, { tipo: "cargo", monto: 5000.1 }], 2000.3);
  assert.deepEqual(filas.map((f) => f.saldo), [2000.3, 5000.3, 5000.1]);
});

test("busca sin acentos", () => assert.equal(normalizar(" María GONZÁLEZ "), "maria gonzalez"));

test("arma el WhatsApp solo si el número está completo", () => {
  const bien = { "11 5555-5555": "5491155555555", "011 15 5555-5555": "5491155555555", "02356 15-400000": "5492356400000",
    "2356 400000": "5492356400000", "+54 9 2356 40-0000": "5492356400000", "+54 2356 400000": "5492356400000", "236 15 4000000": "5492364000000" };
  for (const [t, esperado] of Object.entries(bien)) assert.equal(numeroWhatsApp(t), esperado, t);
  for (const t of ["", "400000", "15 400000", "123", null]) assert.equal(numeroWhatsApp(t), null, String(t));
});
