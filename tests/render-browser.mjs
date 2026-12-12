import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

const pw = process.env.PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href)
  : await import("playwright");
const root = path.resolve(process.env.RENDER_DIST_DIR || "dist");
assert(fs.existsSync(path.join(root, "index.html")), "Run npm run build first");
const reportDir = process.env.RENDER_REPORT_DIR || "review/browser-render";
fs.mkdirSync(reportDir, { recursive: true });

const server = http.createServer((req, res) => {
  const target = path.resolve(
    root,
    "." +
      new URL(req.url, "http://localhost").pathname.replace(
        /\/$/,
        "/index.html",
      ),
  );
  if (
    !target.startsWith(root + path.sep) ||
    !fs.existsSync(target) ||
    !fs.statSync(target).isFile()
  ) {
    res.writeHead(404).end();
    return;
  }
  res.setHeader(
    "Content-Type",
    {
      ".html": "text/html; charset=utf-8",
      ".mjs": "text/javascript",
      ".json": "application/json",
      ".glb": "model/gltf-binary",
    }[path.extname(target)] || "application/octet-stream",
  );
  fs.createReadStream(target).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port + "/";
const browser = await pw.chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
  ],
});
const rows = [];
const allErrors = [];
const waitStatus = (page, re) =>
  page.waitForFunction(
    (source) =>
      new RegExp(source).test(
        document.querySelector("#rendererStatus")?.textContent || "",
      ),
    re.source,
    { timeout: 40000 },
  );
async function setup(viewport = { width: 1366, height: 768 }, route) {
  const page = await browser.newPage({ viewport });
  const requests = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("blob:")) requests.push(r.url());
  });
  page.on("pageerror", (err) => allErrors.push(String(err)));
  if (route) await route(page);
  await page.goto(base, { waitUntil: "load" });
  return { page, requests };
}
async function svgVisible(page) {
  assert(await page.locator("#scene").isVisible(), "SVG fallback hidden");
  assert.equal(await page.locator("#scene3d canvas").count(), 0);
}
const readout = (page) =>
  page.evaluate(() => ({
    lesson: document.querySelector("#lesson").value,
    mode: document.querySelector("#mode").value,
    note: document.querySelector("#pitch").textContent,
    bass: document.querySelector("#bass").textContent,
    hand:
      document.querySelector("#right").textContent +
      "/" +
      document.querySelector("#left").textContent,
  }));
async function setCounterBassPose(page) {
  await page.locator("#lesson").selectOption("L-SC-UP");
  await page.locator("#next").click();
  await page.locator("#next").click();
  await page.locator("#still").click();
  assert.match(await page.locator("#bass").textContent(), /카운터|CB/);
}
async function check(name, fn) {
  try {
    await fn();
    rows.push({ name, status: "pass" });
    console.log("PASS", name);
  } catch (e) {
    rows.push({ name, status: "fail", message: String(e) });
    console.error("FAIL", name, String(e));
  }
}
try {
  await check(
    "lazy body GLB, correct key/counterbass view, WebGL loss, UI preserved",
    async () => {
      const { page, requests } = await setup();
      try {
        // Start with a real validated asset. The production manifest is read as-is.
        assert(
          !requests.some(
            (url) => url.endsWith(".glb") || /scene3d-.*\.mjs/.test(url),
          ),
        );
        await page.locator("#rendererMode").selectOption("svg");
        await setCounterBassPose(page);
        const before = await readout(page);
        await page.locator("#view").click();
        await page.locator("#rendererMode").selectOption("body");
        await waitStatus(page, /3D 악기 보기 ·/);
        assert(await page.locator("#scene3d canvas").isVisible());
        assert.equal(await page.locator("#scene3d canvas").count(), 1);
        assert.deepEqual(
          requests
            .filter((u) => u.endsWith(".glb"))
            .map((u) => new URL(u).pathname.split("/").pop()),
          ["accordion_light.glb"],
        );
        assert.deepEqual(await readout(page), before);
        await page.screenshot({
          path: path.join(reportDir, "body-front.png"),
          fullPage: true,
        });
        await page.locator('#zoom button[data-id="left"]').click();
        await page.waitForTimeout(150);
        assert(await page.locator("#scene3d canvas").isVisible());
        assert.deepEqual(await readout(page), before);
        await page.screenshot({
          path: path.join(reportDir, "body-counterbass.png"),
          fullPage: true,
        });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(150);
        await page.screenshot({
          path: path.join(reportDir, "body-mobile-counterbass.png"),
          fullPage: true,
        });
        const contextLost = await page
          .locator("#scene3d canvas")
          .evaluate((canvas) => {
            const gl = canvas.getContext("webgl2");
            const extension = gl?.getExtension("WEBGL_lose_context");
            if (!extension) return false;
            extension.loseContext();
            return true;
          });
        assert(contextLost, "WebGL context loss extension unavailable");
        await waitStatus(page, /WebGL 연결 손실.*2D/);
        await svgVisible(page);
        assert.deepEqual(await readout(page), before);
        await page.screenshot({
          path: path.join(reportDir, "context-loss-svg.png"),
          fullPage: true,
        });
      } finally {
        await page.close();
      }
    },
  );
  await check("HTTP 404 model failure remains on the same step", async () => {
    const { page } = await setup(undefined, (page) =>
      page.route("**/accordion_light.glb", (route) =>
        route.fulfill({ status: 404, body: "missing" }),
      ),
    );
    try {
      await page.locator("#rendererMode").selectOption("svg");
      await setCounterBassPose(page);
      const before = await readout(page);
      await page.locator("#rendererMode").selectOption("body");
      await waitStatus(page, /3D 파일 다운로드 실패.*2D/);
      await svgVisible(page);
      assert.deepEqual(await readout(page), before);
    } finally {
      await page.close();
    }
  });
  await check(
    "wrong manifest data fingerprint prevents model download",
    async () => {
      const { page, requests } = await setup(undefined, (page) =>
        page.route("**/accordion_manifest.json", async (route) => {
          const response = await route.fetch();
          const manifest = await response.json();
          const artifact = manifest.artifacts.find(
            (a) => a.path === "data/accordion_layout.json",
          );
          artifact.sha256 = "0".repeat(64);
          await route.fulfill({ json: manifest });
        }),
      );
      try {
        const before = await readout(page);
        await page.locator("#rendererMode").selectOption("body");
        await waitStatus(page, /3D 자료 지문 불일치.*2D/);
        await svgVisible(page);
        assert(!requests.some((u) => u.endsWith(".glb")));
        assert.deepEqual(await readout(page), before);
      } finally {
        await page.close();
      }
    },
  );
  await check("unapproved combined/free hand motion is SVG", async () => {
    const { page, requests } = await setup();
    try {
      const before = await readout(page);
      await page.locator("#rendererMode").selectOption("3d");
      await waitStatus(page, /이 운지는 2D/);
      await svgVisible(page);
      assert(!requests.some((u) => u.endsWith(".glb")));
      assert.deepEqual(await readout(page), before);
    } finally {
      await page.close();
    }
  });
  await check(
    "cancelled slow 3D response cannot replace selected 2D mode",
    async () => {
      let release;
      let requested;
      const began = new Promise((resolve) => (requested = resolve));
      const hold = new Promise((resolve) => (release = resolve));
      const { page } = await setup(undefined, (page) =>
        page.route("**/accordion_manifest.json", async (route) => {
          requested();
          await hold;
          await route.continue().catch(() => {});
        }),
      );
      try {
        await page.locator("#rendererMode").selectOption("body");
        await Promise.race([
          began,
          new Promise((_, reject) =>
            setTimeout(() => reject(Error("Manifest not requested")), 10000),
          ),
        ]);
        const before = await readout(page);
        await page.locator("#rendererMode").selectOption("svg");
        release();
        await page.waitForTimeout(250);
        await svgVisible(page);
        assert.deepEqual(await readout(page), before);
      } finally {
        release();
        await page.close();
      }
    },
  );
  await check("automatic mode honors anatomical hold", async () => {
    const manifest=JSON.parse(fs.readFileSync(path.join(root,"assets/accordion-3d-r1/data/accordion_manifest.json"),"utf8"));
    if(manifest.verification.approvedClips?.length) return;
    const {page,requests}=await setup();
    try{
      await page.locator("#lesson").selectOption("L-SC-UP");
      await page.locator("#view").click();
      await page.locator("#still").click();
      await page.waitForTimeout(150);
      assert(await page.locator("#scene").isVisible());
      assert(!requests.some(u=>u.endsWith(".glb")||/scene3d-.*\.mjs/.test(u)));
    }finally{await page.close()}
  });
  await check("all mechanically checked original single-hand previews render", async () => {
    const manifest=JSON.parse(fs.readFileSync(path.join(root,"assets/accordion-3d-r1/data/accordion_manifest.json"),"utf8"));
    const catalog=JSON.parse(fs.readFileSync("data/accordion_exercises.json","utf8"));
    const ids=["P-C","P-D","S-C","S-G","S-F","L-C","L-G","L-F","L-ALT-C","L-ALT-G7","L-ALT-DM","L-SC-UP","L-SC-DOWN"];
    const approved=manifest.verification.previewClips??manifest.verification.approvedClips;
    if(!approved.length){ console.log("No mechanically approved hand clips yet; SVG gate test only");return; }
    const {page,requests}=await setup();
    try{
      await page.locator("#rendererMode").selectOption("svg");
      let checked=0;
      for(let i=0;i<ids.length;i++){
        const ex=catalog.exercises[i];
        if(!approved.includes(ex.clip)) continue;
        await page.locator("#lesson").selectOption(ids[i]);
        if(ex.hand==="right") await page.locator("#mode").selectOption("melody");
        if((await page.locator("#still").getAttribute("aria-pressed"))!=="true") await page.locator("#still").click();
        if((await page.locator("#rendererMode").inputValue())!=="3d")await page.locator("#rendererMode").selectOption("3d");
        await waitStatus(page,/3D 검수용|3D 기하 검사 통과/);
        assert(await page.locator("#scene3d canvas").isVisible());
        assert.equal(await page.locator("#scene3d canvas").count(),1);
        const side=ex.hand==="right"?"R":"L";
        assert.match(await page.locator(ex.hand==="right"?"#right":"#left").textContent(),new RegExp(ex.steps[0].finger+"번"));
        if(i===0||i===11){
          await page.locator('#zoom button[data-id="'+(side==="R"?"right":"left")+'"]').click();
          await page.screenshot({path:path.join(reportDir,"3d-"+ids[i]+".png"),fullPage:true});
          await page.locator('#zoom button[data-id="all"]').click();
        }
        checked++;
      }
      assert.equal(checked,approved.length);
      assert(requests.some(u=>u.endsWith("accordion_hands_light.glb")));
      console.log("Actual 3D lesson previews:",checked);
    }finally{await page.close();}
  });
  await check("no unhandled page errors", () =>
    assert.deepEqual(allErrors, []),
  );
} finally {
  fs.writeFileSync(
    path.join(reportDir, "results.json"),
    JSON.stringify({ results: rows, errors: allErrors }, null, 2),
  );
  await browser.close();
  server.close();
}
if (rows.some((row) => row.status === "fail")) process.exitCode = 1;
