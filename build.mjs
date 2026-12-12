import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { build } from "esbuild";
import { zipSync } from "fflate";
import { execFileSync } from "node:child_process";

execFileSync(process.execPath,["tests/data.mjs"],{stdio:"inherit"});

const dist = "dist";
const revision = "accordion-3d-r1";
const assetRoot = path.join("public", "assets", revision);
const hasScene = fs.existsSync("src/render/scene3d.ts");
const assetsPresent = fs.existsSync(path.join(assetRoot, "data/accordion_manifest.json")) &&
  fs.existsSync(path.join(assetRoot, "glb/accordion_light.glb"));
const enable3D = process.env.ACCORDION_3D !== "0" && hasScene && assetsPresent;
let autoHands = false;
if (enable3D) {
  const manifest = JSON.parse(fs.readFileSync(path.join(assetRoot,"data/accordion_manifest.json"),"utf8"));
  autoHands = manifest.verification?.status === "pass" && manifest.verification?.approvedClips?.length > 0;
  // Every publicly copied GLB must be the version described by this manifest.
  for (const relative of ["glb/accordion_hands_light.glb","glb/accordion_light.glb"]) {
    const f=path.join(assetRoot,relative);
    if (!fs.existsSync(f)) continue;
    const bytes=fs.readFileSync(f);
    const artifact=manifest.artifacts?.find(x=>x.path===relative);
    if (!artifact || artifact.bytes!==bytes.length || artifact.sha256!==createHash("sha256").update(bytes).digest("hex"))
      throw Error("Outdated model manifest: "+relative+" (run check:assets)");
  }
}
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
const options = {
  bundle: true,
  write: false,
  loader: { ".csv": "text" },
  target: "es2021",
  legalComments: "inline",
};
let moduleUrl = "";
if (enable3D) {
  const { outputFiles } = await build({
    ...options, entryPoints: ["src/render/scene3d.ts"], format: "esm", minify: true,
  });
  const bytes = outputFiles[0].contents;
  const name = "scene3d-" + createHash("sha256").update(bytes).digest("hex").slice(0,16) + ".mjs";
  fs.writeFileSync(path.join(dist,name), bytes);
  moduleUrl = "./" + name;
  // Explicit public paths; no source, reference pack, full resolution model, or QA reports.
  for (const relative of ["data/accordion_manifest.json", "glb/accordion_hands_light.glb", "glb/accordion_light.glb"]) {
    const src = path.join(assetRoot, relative);
    if (!fs.existsSync(src)) continue;
    const dest = path.join(dist, "assets", revision, relative);
    fs.mkdirSync(path.dirname(dest), {recursive:true});
    fs.copyFileSync(src,dest);
  }
}

const html = fs.readFileSync("src/index.html", "utf8")
  .replace("/*style*/", () => fs.readFileSync("src/style.css", "utf8"));
const bundle = async url => (await build({
  ...options, entryPoints: ["src/main.ts"], format: "iife",
  define: {__ACCORDION_3D_MODULE__:JSON.stringify(url), __ACCORDION_AUTO_HANDS__:JSON.stringify(!!url && autoHands)},
  minify: true,
})).outputFiles[0].text;
const wrap = script => html.replace("/*app*/", () => script.replace(/<\/script/gi, "<\\/script"));
const online = wrap(await bundle(moduleUrl));
const offline = wrap(await bundle(""))
  .replace(/<p><a href="\.\/accordion-kit\.zip".*?<\/a><\/p>/, "");
fs.writeFileSync(path.join(dist,"index.html"), online);
const kit = {};
function collect(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
    if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
    const f = path.join(dir,entry.name);
    if (entry.isDirectory()) collect(f);
    else if (entry.isFile()) kit[f.replaceAll("\\","/")] = fs.readFileSync(f);
  }
}
for (const dir of ["src","data","tests","tools"]) collect(dir);
for (const file of ["build.mjs","package.json","package-lock.json","tsconfig.json","README.md"]) {
  if (fs.existsSync(file)) kit[file] = fs.readFileSync(file);
}
kit["index.html"] = Buffer.from(offline);
fs.writeFileSync(path.join(dist,"accordion-kit.zip"), zipSync(kit,{level:6}));
fs.writeFileSync(path.join(dist,"release.json"), JSON.stringify({assetRevision:enable3D?revision:null,moduleUrl,mode:enable3D?"asset-available":"svg",offline:true}));
console.log({mode:enable3D?"3D module available; per-clip approval enforced":"SVG", packageFiles:Object.keys(kit).length, initialHtmlBytes:Buffer.byteLength(online)});
