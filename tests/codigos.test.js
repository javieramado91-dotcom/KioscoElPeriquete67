import test from "node:test";
import assert from "node:assert/strict";
import { claveCodigo, digitoControlValido, limpiarCodigo, mismoCodigo, pareceCodigo } from "../js/utils/codigos.js";

test("compara códigos sin importar ceros adelante, espacios ni guiones", () => {
  assert.equal(mismoCodigo("036000291452", "0036000291452"), true);
  assert.equal(mismoCodigo(" 779-0000000012 ", "7790000000012"), true);
  assert.equal(mismoCodigo("7790000000012", "7790000000029"), false);
  assert.equal(claveCodigo("abc-01"), "ABC01");
  assert.equal(limpiarCodigo(null), "");
});

test("dos productos sin código no son el mismo", () => {
  assert.equal(mismoCodigo("", ""), false);
  assert.equal(mismoCodigo(null, undefined), false);
});

test("descarta lecturas con el dígito de control mal", () => {
  assert.equal(digitoControlValido("7792684001673"), true);
  assert.equal(digitoControlValido("7792684001674"), false);
  assert.equal(digitoControlValido("036000291452"), true);
  assert.equal(digitoControlValido("96385074"), true);
  assert.equal(digitoControlValido("1234"), false);
});

test("distingue un código de un nombre", () => {
  assert.equal(pareceCodigo("7792684001673"), true);
  assert.equal(pareceCodigo("coca 1.5"), false);
  assert.equal(pareceCodigo("123"), false);
});
