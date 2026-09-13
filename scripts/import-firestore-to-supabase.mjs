import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import {
  COLECCIONES_KIOSCO,
  mapearDocumentoFirestore,
  normalizarFila,
} from "./lib/kiosco-mapping.mjs";
import { validarDestinoSupabase } from "./lib/supabase-target.mjs";

const SOURCE_PROJECT_ID = "kioscoelperiquete67";
const PAGE_SIZE = 400;
const apply = process.argv.includes("--apply");
const resume = process.argv.includes("--resume");
const staging = process.argv.includes("--staging");
const exportPath = process.argv.slice(2).find((arg) => !arg.startsWith("--"));

if (!exportPath) {
  throw new Error("Indicá el archivo exportado por scripts/export-firestore.mjs.");
}

const source = JSON.parse(await readFile(exportPath, "utf8"));
if (source.formatVersion !== 1 || source.projectId !== SOURCE_PROJECT_ID) {
  throw new Error("El archivo no es una exportación compatible del proyecto Firebase de Kiosco.");
}

const docsByTable = {};
const rowsByTable = {};
for (const table of COLECCIONES_KIOSCO) {
  const documents = source.collections?.[table];
  if (!Array.isArray(documents)) throw new Error("Falta la colección " + table + " en el backup.");
  const ids = new Set();
  docsByTable[table] = documents;
  rowsByTable[table] = documents.map((document) => {
    const row = mapearDocumentoFirestore(table, document);
    if (ids.has(row.id)) throw new Error("El backup contiene IDs duplicados en " + table + ".");
    ids.add(row.id);
    return row;
  });
}

function contarHuerfanos() {
  const clientes = new Set(rowsByTable.clientes.map((row) => row.id));
  return ["movimientos", "notas"].reduce((count, table) => count + rowsByTable[table]
    .filter((row) => row.cliente_id && !clientes.has(row.cliente_id)).length, 0);
}

for (const table of COLECCIONES_KIOSCO) {
  process.stdout.write(table + ": origen=" + rowsByTable[table].length + "\n");
}
process.stdout.write("Relaciones a cliente sin coincidencia (se preservan como Firestore): " + contarHuerfanos() + "\n");

if (!apply) {
  if (resume) throw new Error("--resume requiere --apply.");
  await new Promise((resolve) => process.stdout.write(
    "DRY RUN: no se conectó ni escribió en Supabase. Usá --apply tras backup y pruebas.\n",
    resolve,
  ));
  process.exit(0);
}

const supabaseUrl = process.env.SUPABASE_URL?.trim();
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!supabaseUrl || !serviceKey) {
  throw new Error("Para --apply se requieren SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno local.");
}
validarDestinoSupabase({
  url: supabaseUrl,
  staging,
  refStaging: process.env.SUPABASE_STAGING_PROJECT_REF?.trim(),
});
if (/^sb_publishable_/i.test(serviceKey)) {
  throw new Error("Se requiere una clave de servidor, nunca la publishable key.");
}
if (!/^sb_secret_/i.test(serviceKey)) {
  const tokenClaims = serviceKey.split(".")[1];
  let role;
  try {
    role = JSON.parse(Buffer.from(tokenClaims, "base64url").toString("utf8")).role;
  } catch {
    role = "";
  }
  if (role !== "service_role") throw new Error("La clave configurada no es service_role.");
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
}).schema("kiosco");

async function listarFilas(table) {
  const rows = [];
  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .order("id")
      .range(start, start + PAGE_SIZE - 1);
    if (error) throw Object.assign(new Error("No se pudo verificar " + table), { code: error.code });
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

const destinosIniciales = {};
for (const table of COLECCIONES_KIOSCO) {
  const current = await listarFilas(table);
  if (current.length && !resume) {
    throw new Error(
      "La tabla kiosco." + table + " ya contiene datos. No se escribió nada; usá --resume solo para un import interrumpido.",
    );
  }
  const sourceById = new Map(rowsByTable[table].map((row) => [row.id, row]));
  for (const row of current) {
    const expected = sourceById.get(row.id);
    if (!expected || normalizarFila(table, expected) !== normalizarFila(table, row)) {
      throw new Error("kiosco." + table + " contiene una fila ajena o divergente; se aborta sin sobrescribirla.");
    }
  }
  destinosIniciales[table] = current;
}

for (const table of COLECCIONES_KIOSCO) {
  const existingIds = new Set(destinosIniciales[table].map((row) => row.id));
  const missing = rowsByTable[table].filter((row) => !existingIds.has(row.id));
  for (let start = 0; start < missing.length; start += PAGE_SIZE) {
    const batch = missing.slice(start, start + PAGE_SIZE);
    const { error } = await supabase.from(table).insert(batch);
    if (error) {
      process.stderr.write("Falló kiosco." + table + " (código " + (error.code ?? "sin código") + ").\n");
      process.stderr.write("No se borraron datos. Revisá el estado y reintentá con --apply --resume.\n");
      process.exitCode = 1;
      process.exit();
    }
  }
}

let differences = 0;
process.stdout.write("\ntabla | registros_origen | registros_destino | resultado\n");
for (const table of COLECCIONES_KIOSCO) {
  const targetRows = await listarFilas(table);
  const sourceRows = rowsByTable[table];
  const sourceById = new Map(sourceRows.map((row) => [row.id, row]));
  let equal = targetRows.length === sourceRows.length;
  if (equal) {
    for (const targetRow of targetRows) {
      const sourceRow = sourceById.get(targetRow.id);
      if (!sourceRow || normalizarFila(table, sourceRow) !== normalizarFila(table, targetRow)) {
        equal = false;
        break;
      }
    }
  }
  if (!equal) differences++;
  process.stdout.write(
    table + " | " + sourceRows.length + " | " + targetRows.length + " | " + (equal ? "OK" : "DIFERENCIA") + "\n",
  );
}

if (differences) {
  process.stderr.write("Hay diferencias; no se modificó ni eliminó el origen.\n");
  process.exitCode = 1;
} else {
  process.stdout.write("Validación de filas e IDs completada. Firestore sigue intacto.\n");
}
