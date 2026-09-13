import test from "node:test";
import assert from "node:assert/strict";
import { mapearDocumentoFirestore, normalizarFila } from "../scripts/lib/kiosco-mapping.mjs";

test("conserva ID, valores antiguos y campos originales sin mezclar esquemas", () => {
  const row = mapearDocumentoFirestore("productos", {
    id: "firestore-id",
    data: {
      nombre: "Yerba",
      precio: 1250.5,
      cantidad: 3,
      campo_legacy: "conservar",
    },
  });

  assert.equal(row.id, "firestore-id");
  assert.equal(row.nombre, "Yerba");
  assert.equal(row.precio, 1250.5);
  assert.equal(row.campo_legacy, undefined);
  assert.equal(row.datos_origen.campo_legacy, "conservar");
  assert.equal(row.fecha_creacion, null);
});

test("usa el ID de documento como fecha histórica faltante y normaliza filas", () => {
  const row = mapearDocumentoFirestore("ganancias", {
    id: "2026-01-02",
    data: { monto: 100 },
  });
  const databaseRow = { ...row, monto: "100.00" };

  assert.equal(row.id, "2026-01-02");
  assert.equal(row.fecha, "2026-01-02");
  assert.equal(normalizarFila("ganancias", row), normalizarFila("ganancias", databaseRow));
});

test("normaliza timestamps para PostgreSQL y conserva su tipo para rollback", () => {
  const row = mapearDocumentoFirestore("clientes", {
    id: "cliente-1",
    data: {
      nombre: "Ana",
      fecha_creacion: { toDate: () => new Date("2025-04-03T12:30:00.000Z") },
      campo_legacy: { anidado: new Date("2024-02-01T10:00:00.000Z") },
    },
  });
  assert.equal(row.fecha_creacion, "2025-04-03T12:30:00.000Z");
  assert.deepEqual(row.datos_origen.fecha_creacion, {
    __tipo: "firestore-timestamp",
    iso: "2025-04-03T12:30:00.000Z",
  });
  assert.deepEqual(row.datos_origen.campo_legacy.anidado, {
    __tipo: "firestore-timestamp",
    iso: "2024-02-01T10:00:00.000Z",
  });
});
