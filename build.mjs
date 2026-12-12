import { mkdirSync } from "node:fs";
mkdirSync("dist", { recursive: true });
import { build } from "esbuild";
import fs from "node:fs";
const bundle = async (entry) =>
  (
    await build({
      entryPoints: [entry],
      bundle: true,
      write: false,
      loader: { ".csv": "text" },
      target: "es2021",
    })
  ).outputFiles[0].text;
const html = fs
  .readFileSync("src/index.html", "utf8")
  .replace("/*style*/", () => fs.readFileSync("src/style.css", "utf8"));
const app = await bundle("src/main.ts");
fs.writeFileSync(
  "dist/index.html",
  html.replace("/*app*/", () => app),
);
import { zipSync } from "fflate";
const kit = {};
for (const dir of ["src", "tests", "review"]) {
  for (const name of fs.readdirSync(dir))
    kit[dir + "/" + name] = fs.readFileSync(dir + "/" + name);
}
for (const file of [
  "build.mjs",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
])
  kit[file] = fs.readFileSync(file);
const offline = fs
  .readFileSync("dist/index.html", "utf8")
  .replace(/<p><a href="\.\/accordion-kit\.zip".*?<\/a><\/p>/, "");
kit["index.html"] = Buffer.from(offline);
fs.writeFileSync("dist/accordion-kit.zip", zipSync(kit));
