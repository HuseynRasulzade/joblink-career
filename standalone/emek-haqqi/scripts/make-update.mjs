// Packs the built pages (dist/) into one update file and writes the latest.json that points to it.
// Usage: npm run update:build  (after the version in package.json was raised); output: update/
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const files = {};
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else files[relative("dist", full).split("\\").join("/")] = readFileSync(full).toString("base64");
  }
};
walk("dist");
const notes = process.argv[2] || "";
const bundle = JSON.stringify({ version: pkg.version, shellApi: 1, notes, files });
const name = `kadr-${pkg.version}.json`;
mkdirSync("update", { recursive: true });
writeFileSync(join("update", name), bundle);
const sha256 = createHash("sha256").update(bundle).digest("hex");
writeFileSync(join("update", "latest.json"), JSON.stringify({ version: pkg.version, shellApi: 1, url: name, sha256, notes }, null, 2) + "\n");
console.log(`update/${name} (${(bundle.length / 1e6).toFixed(2)} MB), sha256 ${sha256.slice(0, 12)}…`);
