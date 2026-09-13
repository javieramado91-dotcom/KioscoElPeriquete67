import { readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const roots = ["api", "js", "scripts", "tests"];
const files = [];

async function collect(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await collect(path);
    else if (/\.(?:mjs|js)$/.test(entry.name)) files.push(path);
  }
}

for (const directory of roots) await collect(join(root, directory));

let failed = false;
for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    failed = true;
    process.stderr.write(result.stderr || result.stdout);
    process.stderr.write("Sintaxis inválida: " + file + "\n");
  }
}

if (failed) process.exitCode = 1;
else process.stdout.write("Sintaxis correcta en " + files.length + " archivos JavaScript.\n");
