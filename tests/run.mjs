// Runs every test: each folder's check.mjs, which needs Node and Pandoc only, then each
// folder's pixels.mjs and browser.mjs, which need the tools named by TEST_TOOLS and say they
// are skipped when that isn't set. Exits 1 if any test fails. Used by `npm test`.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const tests = path.dirname(fileURLToPath(import.meta.url));
const folders = fs.readdirSync(tests, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== "lib")
  .map((entry) => entry.name)
  .sort();

let failed = [];
for (const script of ["check.mjs", "pixels.mjs", "browser.mjs"]) {
  for (const folder of folders) {
    const file = path.join(tests, folder, script);
    if (!fs.existsSync(file)) continue;
    const run = spawnSync(process.execPath, [file], { stdio: "inherit" });
    if (run.status !== 0) failed.push(`${folder}/${script}`);
  }
}
console.log(failed.length ? `\nFailed: ${failed.join(", ")}` : "\nAll tests passed.");
process.exitCode = failed.length ? 1 : 0;
