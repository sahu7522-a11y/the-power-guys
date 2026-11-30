#!/usr/bin/env node
import crypto from "crypto";
import fs from "fs";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

function fail(msg) {
  console.error("FAIL:", msg);
  process.exit(1);
}

function assert(cond, msg) {
  if (!cond) fail(msg);
}

const assetsHtmlPath = path.join(ROOT, "app/src/main/assets/index.html");
const previewHtmlPath = path.join(ROOT, "public/assets/aistudio/index_859e2750.html");
const manifestPath = path.join(ROOT, "public/update-manifest.json");
const mainActivityPath = path.join(ROOT, "app/src/main/java/com/thepowerguys/app/MainActivity.java");
const manifestXmlPath = path.join(ROOT, "app/src/main/AndroidManifest.xml");
const buildGradlePath = path.join(ROOT, "app/build.gradle");
const filePathsXmlPath = path.join(ROOT, "app/src/main/res/xml/file_paths.xml");
const serverPath = path.join(ROOT, "server.ts");
const workflowPath = path.join(ROOT, ".github/workflows/build-debug-apk.yml");

// 1. Verify HTML assets exist and are byte-identical
const assetsBuf = fs.readFileSync(assetsHtmlPath);
const previewBuf = fs.readFileSync(previewHtmlPath);
assert(assetsBuf.equals(previewBuf), "app/src/main/assets/index.html and public/assets/aistudio/index_859e2750.html must be byte-identical");

const htmlText = assetsBuf.toString("utf8");
const liveSha = crypto.createHash("sha256").update(assetsBuf).digest("hex");

// 2. Verify protected client App Update module & UI markers
const requiredHtmlMarkers = [
  "TPG_APP_UPDATE_MODULE START",
  "TPG_APP_UPDATE_MODULE END",
  'id="tpg-app-update-banner"',
  'id="tpg-settings-update-card"',
  'id="tpg-upd-check-btn"',
  'appUpdate: "tpg_app_update_meta_v1"',
  'id: "app_update"',
  "function checkForAppUpdate(",
  "function triggerAppUpdateInstall(",
  "function tpgEvaluateManifestUpdate(",
  "function tpgCompareSemver(",
  "function dismissAppUpdateBanner(",
  "function resetAppOtaToBundled(",
  "window.onTpgUpdateProgress",
  "window.onTpgOtaComplete",
  "window.onTpgApkUpdateStatus"
];
for (const marker of requiredHtmlMarkers) {
  assert(htmlText.includes(marker), `Missing protected HTML/JS marker: ${marker}`);
}

// 3. Verify canonical public/update-manifest.json matches HTML build
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
assert(typeof manifest.appVersion === "string" && manifest.appVersion.length >= 3, "manifest.appVersion missing");
assert(Number.isInteger(manifest.buildNumber) && manifest.buildNumber >= 19001, "manifest.buildNumber invalid");
assert(manifest.bundleSha256 === liveSha, `manifest.bundleSha256 mismatch (expected ${liveSha}, got ${manifest.bundleSha256})`);
assert(manifest.bundleSize === assetsBuf.byteLength, `manifest.bundleSize mismatch (expected ${assetsBuf.byteLength}, got ${manifest.bundleSize})`);

// 4. Verify Android native same-origin OTA + FileProvider APK installer
const javaText = fs.readFileSync(mainActivityPath, "utf8");
const requiredJavaMarkers = [
  "SAME-ORIGIN OTA + BUNDLED ASSET LOADER",
  "tryServeValidatedOtaIndex",
  "public String getAppVersionInfo()",
  "public void applyOtaUpdate(",
  "public void downloadAndInstallApk(",
  "public void resetOtaToBundled()",
  "currentNativeCode > baseNativeCode",
  "FileProvider.getUriForFile",
  "TPG_APP_UPDATE_MODULE"
];
for (const marker of requiredJavaMarkers) {
  assert(javaText.includes(marker), `Missing protected MainActivity.java marker: ${marker}`);
}

const xmlText = fs.readFileSync(manifestXmlPath, "utf8");
assert(xmlText.includes("android.permission.REQUEST_INSTALL_PACKAGES"), "AndroidManifest.xml missing REQUEST_INSTALL_PACKAGES");
assert(xmlText.includes("androidx.core.content.FileProvider"), "AndroidManifest.xml missing FileProvider");
assert(fs.existsSync(filePathsXmlPath), "app/src/main/res/xml/file_paths.xml missing");

const gradleText = fs.readFileSync(buildGradlePath, "utf8");
assert(
  gradleText.includes("29:F6:3E:88:D1:98:DE:AD:09:A4:20:65:3A:3C:46:12:1E:70:87:1F:FE:CA:E0:95:06:62:33:D7:44:B6:68:01"),
  "app/build.gradle lost fixed PKCS12 signing key fingerprint!"
);

const serverText = fs.readFileSync(serverPath, "utf8");
assert(serverText.includes('app.get("/api/app-update/manifest"'), "server.ts missing /api/app-update/manifest");
assert(serverText.includes('app.get("/api/app-update/bundle"'), "server.ts missing /api/app-update/bundle");

const wfText = fs.readFileSync(workflowPath, "utf8");
assert(wfText.includes("release-update-manifest.json"), "CI workflow missing GitHub fallback manifest generation");

// 5. Behavioral runtime test inside isolated Node VM (update logic + 100% localStorage preservation)
const modStart = htmlText.indexOf("/* =========================================================================\n       === PROTECTED: TPG_APP_UPDATE_MODULE START");
const modEnd = htmlText.indexOf("/* === PROTECTED: TPG_APP_UPDATE_MODULE END === */");
assert(modStart > 0 && modEnd > modStart, "Could not locate protected JS module block");
const moduleCode = htmlText.slice(modStart, modEnd);

const store = new Map([
  ["tpg_pro_team", JSON.stringify([{ id: "t1", name: "Rakesh", dailyRate: 500 }])],
  ["tpg_v6_haziri_v1", JSON.stringify([{ id: "h1", staffId: "t1", date: "2026-11-30", status: "P" }])],
  ["tpg_pro_customers", JSON.stringify([{ id: "c1", name: "Sharma Ji", balance: 2500 }])],
  ["tpg_pro_mat_items", JSON.stringify([{ name: "1.5mm Copper Wire", qty: 4 }])],
  ["tpg_pro_saved_docs", JSON.stringify([{ id: "doc1", total: 12000 }])],
  ["tpg_v6_fsai_history_work_v1", JSON.stringify([{ role: "user", text: "Rakesh ka haziri" }])],
  ["tpg_v6_fsai_history_normal_v1", JSON.stringify([{ role: "user", text: "Hello" }])],
  ["tpg_v6_fsai_history_romantic_v1", JSON.stringify([{ role: "user", text: "Hi jaan" }])]
]);

const sandbox = {
  console,
  Date,
  Math,
  JSON,
  Object,
  Number,
  String,
  Boolean,
  Array,
  URL,
  setTimeout: () => 0,
  clearTimeout: () => {},
  currentLang: "hi",
  GEM_AI_DEFAULT_CLOUD_BASE: "https://example.run.app",
  esc: (s) => String(s ?? ""),
  showToast: () => {},
  KEYS: {
    team: "tpg_pro_team",
    v6Haziri: "tpg_v6_haziri_v1",
    customers: "tpg_pro_customers",
    materialItems: "tpg_pro_mat_items",
    savedDocs: "tpg_pro_saved_docs",
    v6FsAiHistoryWork: "tpg_v6_fsai_history_work_v1",
    v6FsAiHistoryNormal: "tpg_v6_fsai_history_normal_v1",
    v6FsAiHistoryRomantic: "tpg_v6_fsai_history_romantic_v1",
    appUpdate: "tpg_app_update_meta_v1"
  },
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  },
  document: {
    getElementById: () => null
  },
  window: {
    location: { origin: "https://appassets.androidplatform.net", hostname: "appassets.androidplatform.net", href: "https://appassets.androidplatform.net/assets/index.html", reload: () => {} },
    AndroidBridge: {
      getAppVersionInfo: () => JSON.stringify({ nativeVersionName: "1.9.0", nativeVersionCode: 100500, otaActive: false }),
      applyOtaUpdate: () => {},
      downloadAndInstallApk: () => {},
      resetOtaToBundled: () => {}
    }
  }
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(moduleCode, sandbox);

assert(sandbox.tpgCompareSemver("1.9.1", "1.9.0") === 1, "semver 1.9.1 > 1.9.0 failed");
assert(sandbox.tpgCompareSemver("1.10.0", "1.9.9") === 1, "semver 1.10.0 > 1.9.9 failed");
assert(sandbox.tpgCompareSemver("1.9.0", "1.9.0") === 0, "semver 1.9.0 === 1.9.0 failed");

const sameRes = sandbox.tpgEvaluateManifestUpdate({ appVersion: "1.9.0", buildNumber: 19001, minNativeVersionCode: 100000 });
assert(sameRes.updateAvailable === false, "Same build must not trigger infinite update loop");

const otaRes = sandbox.tpgEvaluateManifestUpdate({ appVersion: "1.9.1", buildNumber: 19002, minNativeVersionCode: 100000 });
assert(otaRes.updateAvailable === true && otaRes.installKind === "ota", "Newer compatible bundle should use Instant OTA on Android");

const apkRes = sandbox.tpgEvaluateManifestUpdate({ appVersion: "2.0.0", buildNumber: 20000, minNativeVersionCode: 105000 });
assert(apkRes.updateAvailable === true && apkRes.installKind === "apk", "Higher minNativeVersionCode should route to APK update");

const preCounts = sandbox.tpgSnapshotBusinessDataCounts();
assert(preCounts.team === 1 && preCounts.haziri === 1 && preCounts.customers === 1 && preCounts.materialItems === 1 && preCounts.chats === 3, "Business snapshot counts mismatch");

sandbox.tpgWriteUpdateMeta({ lastCheckedAt: Date.now(), dismissedVersion: "1.9.1#19002", githubRepo: "thepowerguys/app" });
sandbox.dismissAppUpdateBanner();
sandbox.resetAppOtaToBundled();

const postCounts = sandbox.tpgSnapshotBusinessDataCounts();
assert(JSON.stringify(preCounts) === JSON.stringify(postCounts), "Business & chat localStorage data was altered by update actions!");
assert(JSON.parse(store.get("tpg_pro_team"))[0].dailyRate === 500, "Team dailyRate lost!");
assert(JSON.parse(store.get("tpg_v6_fsai_history_romantic_v1"))[0].text === "Hi jaan", "Romantic chat history lost!");

console.log(`APP_UPDATE_VERIFIED_OK | v${manifest.appVersion} (build ${manifest.buildNumber}) | sha256=${liveSha.slice(0, 16)}... | size=${assetsBuf.byteLength} bytes`);
