import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import { zipSync } from "fflate";
import { buildR3Studio } from "./scripts/build-r3-studio.mjs";

fs.mkdirSync("dist", { recursive: true });

const bundle = async (entry) =>
  (
    await build({
      entryPoints: [entry],
      bundle: true,
      write: false,
      loader: { ".csv": "text" },
      target: "es2022",
      minify: true,
      alias: {
        "three": path.resolve("vendor/three/three.module.js"),
        "three/addons": path.resolve("vendor/three/examples/jsm"),
      },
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
fs.rmSync("dist/assets/r3", { recursive: true, force: true });
fs.cpSync("assets/r3", "dist/assets/r3", { recursive: true });
const { offlineHtml } = await buildR3Studio({
  outDir: "dist", assetDir: "assets/r3",
});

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
for (const dir of ["src", "tests", "review", "assets", "scripts", "vendor", "docs"]) {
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

// Offline file URLs cannot fetch adjacent GLBs in several browsers. Supply
// these only in the downloadable copy. Online users still lazy-load one GLB.
// The skin entry must match the default skin model in src/r3-view.ts.
const manifest = JSON.parse(
  fs.readFileSync("assets/r3/r4-manifest.json", "utf8"),
);
const localModels = ["skin", "clay"].map((id) => {
  const file = id === "skin" ? "accordion_hands_realistic_right.glb" : "accordion_hands_light_clay.glb";
  const bytes = fs.readFileSync(`assets/r3/${file}`);
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  if (manifest.sha256[file] !== sha256) {
    throw new Error(`R4 asset SHA256 mismatch: ${file}`);
  }
  const encoded = bytes.toString("base64");
  return `<script type="application/octet-stream" id="local-${id}">${encoded}</script>`;
}).join("");
const offline = html.replace("<body>", () => "<body>" + localModels).replace(
  /<p><a href="\.\/accordion-kit\.zip".*?<\/a><\/p>/,
  "",
);
kit["index.html"] = Buffer.from(offline);
kit["r3/index.html"] = Buffer.from(offlineHtml);
fs.writeFileSync("dist/accordion-kit.zip", zipSync(kit));
