// Builds the Kadr program for Windows and Mac: node build.mjs [win32-x64] [darwin-arm64] [darwin-x64]
// The site (committed state of the repository) and its node_modules for the target system go next to the Electron shell.
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "..", "..");
const out = join(repo, "release");
const work = process.env.KADR_WORK || join(here, ".build");
const version = JSON.parse(readFileSync(join(here, "package.json"), "utf8")).version;
const targets = process.argv.slice(2).length ? process.argv.slice(2) : ["win32-x64", "darwin-arm64", "darwin-x64"];
const sh = (cmd, cwd) => execSync(cmd, { cwd, stdio: "inherit", shell: "/bin/bash" });

mkdirSync(work, { recursive: true });
mkdirSync(out, { recursive: true });
const src = join(work, "site");
if (!existsSync(src)) {
  mkdirSync(src);
  sh(`git archive HEAD -- . ':(exclude)standalone' ':(exclude)release' ':(exclude)public/kadr-update' ':(exclude)tests' ':(exclude)docs' | tar -x -C "${src}"`, repo);
}
for (const target of targets) {
  const [platform, arch] = target.split("-");
  const stage = join(work, target);
  if (!existsSync(join(stage, "node_modules"))) {
    mkdirSync(stage, { recursive: true });
    cpSync(join(repo, "package.json"), join(stage, "package.json"));
    cpSync(join(repo, "package-lock.json"), join(stage, "package-lock.json"));
    sh(`npm ci --os=${platform} --cpu=${arch} --ignore-scripts --no-audit --no-fund`, stage);
  }
  const shell = join(work, `shell-${target}`);
  sh(`npx @electron/packager "${here}" Kadr --platform=${platform} --arch=${arch} --out="${shell}" --overwrite --prune=false --ignore="^/(node_modules|release|\\.build|build\\.mjs)" --app-version=${version}`, here);
  const appDir = join(shell, `Kadr-${platform}-${arch}`);
  const resources = platform === "darwin" ? join(appDir, "Kadr.app", "Contents", "Resources") : join(appDir, "resources");
  const server = join(resources, "server");
  sh(`cp -a "${src}" "${server}" && cp -a "${join(stage, "node_modules")}" "${server}/node_modules"`);
  const name = `Kadr-${version}-${platform === "darwin" ? "mac-" + arch : "windows"}`;
  const zip = join(out, `${name}.zip`);
  if (existsSync(zip)) renameSync(zip, zip + ".old");
  sh(`mv "Kadr-${platform}-${arch}" "${name}" && zip -qry "${zip}" "${name}" && mv "${name}" "Kadr-${platform}-${arch}"`, shell);
  console.log("OK", zip);
}
