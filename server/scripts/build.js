import { readdir } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const skippedDirectories = new Set(["node_modules", ".git"]);

async function collectJavaScriptFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!skippedDirectories.has(entry.name)) {
        files.push(...(await collectJavaScriptFiles(path.join(directory, entry.name))));
      }
    } else if (entry.isFile() && entry.name.endsWith(".js")) {
      files.push(path.join(directory, entry.name));
    }
  }

  return files;
}

const files = await collectJavaScriptFiles(serverRoot);
const failures = [];

for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    failures.push({ file, output: result.stderr || result.stdout || "Syntax check failed." });
  }
}

if (failures.length) {
  for (const failure of failures) {
    console.error(`FAIL ${path.relative(serverRoot, failure.file)}`);
    console.error(failure.output.trim());
  }
  console.error(`Backend build failed: ${failures.length} of ${files.length} JavaScript files failed syntax checks.`);
  process.exitCode = 1;
} else {
  console.log(`Backend build passed: ${files.length} JavaScript files passed syntax checks.`);
}
