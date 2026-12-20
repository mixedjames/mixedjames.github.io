// Checks what the build does with every case in cases.mjs: each "inline" case becomes an
// inline <svg> with no <style> left, and each other case stays an <img> with exactly its
// expected warning. Any other warning for the test lesson is a failure too.
// Needs Node and Pandoc only. Exits 1 on any failure.
// Usage: node tests/svg-style-rules/check.mjs   (KEEP=1 keeps the temporary build)
import { buildCases } from "./build-cases.mjs";

const { build, results, unexplained } = buildCases();
if (build.status !== 0) {
  console.log(build.log);
  throw new Error(`the build failed (exit ${build.status})`);
}

let failures = 0;
for (const r of results) {
  let problem = null;
  if (r.expect === "inline") {
    if (!r.inlined) problem = `not inlined: ${r.reason ?? "no warning"}`;
    else if (/<style/.test(r.inlined)) problem = "a <style> is left in the inlined SVG";
  } else if (r.inlined) {
    problem = "inlined, but should be refused";
  } else if (r.reason !== r.expect) {
    problem = `warning\n      expected: ${r.expect}\n      got:      ${r.reason}`;
  }
  if (problem) {
    failures += 1;
    console.log(`  FAIL ${r.name}: ${problem}`);
  }
}
for (const warning of unexplained) {
  failures += 1;
  console.log(`  FAIL unexpected warning: ${warning}`);
}

// The gradient case: a translated url(#…) gets the same ID prefix as the gradient.
const gradient = results.find((r) => r.name === "p-gradient-url").inlined ?? "";
const id = gradient.match(/ id="([^"]*grad)"/)?.[1];
if (!id || !gradient.includes(`fill="url(#${id})"`)) {
  failures += 1;
  console.log(`  FAIL p-gradient-url: the translated url(#grad) doesn't name the prefixed ID (${id})`);
}

const inlined = results.filter((r) => r.expect === "inline").length;
console.log(`svg-style-rules: ${results.length} cases (${inlined} inlined, ${results.length - inlined} refused), ${failures} failure(s)`);
if (process.env.KEEP) console.log(`  kept: ${build.dir}`);
build.cleanup();
process.exitCode = failures ? 1 : 0;
