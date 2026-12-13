import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import { zipSync } from "fflate";

fs.mkdirSync("dist", { recursive: true });

const bundle = async (entry) =>
  (
    await build({
      entryPoints: [entry],
      bundle: true,
      write: false,
      loader: { ".csv": "text" },
      target: "es2022",
    })
  ).outputFiles[0].text;

const css = fs
  .readFileSync("src/style.css", "utf8")
  .replace(/<\/style/gi, "<\\/style");
const app = (await bundle("src/main.ts")).replace(/<\/script/gi, "<\\/script");

const html = fs
  .readFileSync("src/index.html", "utf8")
  .replace("/*style*/", () => css)
  .replace("/*app*/", () => app);

fs.writeFileSync("dist/index.html", html);

function addDir(dir, kit) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      addDir(fullPath, kit);
    } else if (entry.isFile()) {
      kit[fullPath.replaceAll("\\", "/")] = fs.readFileSync(fullPath);
    }
  }
}

const kit = {};
for (const dir of ["src", "tests", "review"]) {
  addDir(dir, kit);
}
for (const file of [
  "build.mjs",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
]) {
  kit[file] = fs.readFileSync(file);
}

const offline = html.replace(
  /<p><a href="\.\/accordion-kit\.zip".*?<\/a><\/p>/,
  "",
);
kit["index.html"] = Buffer.from(offline);
fs.writeFileSync("dist/accordion-kit.zip", zipSync(kit));
