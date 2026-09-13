import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { COLECCIONES_KIOSCO, convertirValorFirestore } from "./lib/kiosco-mapping.mjs";

const PROJECT_ID = "kioscoelperiquete67";
const outputArg = process.argv.indexOf("--out");
const outputPath = resolve(
  outputArg >= 0 && process.argv[outputArg + 1]
    ? process.argv[outputArg + 1]
    : join(tmpdir(), "kiosco-firestore-" + new Date().toISOString().replaceAll(":", "-") + ".json"),
);
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const relativeOutputPath = relative(repoRoot, outputPath);
const isInsideRepository = relativeOutputPath === ""
  || (relativeOutputPath !== ".."
    && !relativeOutputPath.startsWith(".." + sep)
    && !isAbsolute(relativeOutputPath));
if (isInsideRepository) {
  throw new Error("El backup contiene datos personales: guardalo fuera del repositorio.");
}
if (process.env.FIREBASE_PROJECT_ID !== PROJECT_ID) {
  throw new Error("Definí FIREBASE_PROJECT_ID=kioscoelperiquete67 antes de exportar.");
}

const app = initializeApp(
  { credential: applicationDefault(), projectId: PROJECT_ID },
  "kiosco-firestore-export",
);
const firestore = getFirestore(app);
const collections = {};
const counts = {};

for (const collectionName of COLECCIONES_KIOSCO) {
  const snapshot = await firestore.collection(collectionName).get();
  collections[collectionName] = snapshot.docs.map((document) => ({
    id: document.id,
    data: convertirValorFirestore(document.data()),
  }));
  counts[collectionName] = snapshot.size;
}

const exportData = {
  formatVersion: 1,
  projectId: PROJECT_ID,
  exportedAt: new Date().toISOString(),
  counts,
  collections,
};

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, JSON.stringify(exportData), { encoding: "utf8", mode: 0o600 });
process.stdout.write("Exportación completada (sin modificar Firestore):\n");
for (const [name, count] of Object.entries(counts)) process.stdout.write(name + ": " + count + "\n");
process.stdout.write("Archivo de backup: " + outputPath + "\n");
