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

// 4. Verify Android native same-origin OTA + Play Protect security hardening
const javaText = fs.readFileSync(mainActivityPath, "utf8");
const requiredJavaMarkers = [
  "SAME-ORIGIN OTA + BUNDLED ASSET LOADER",
  "tryServeValidatedOtaIndex",
  "public String getAppVersionInfo()",
  "public void applyOtaUpdate(",
  "public void applyOtaUpdateWithAuth(",
  "public void downloadAndInstallApk(",
  "public void resetOtaToBundled()",
  "currentNativeCode > baseNativeCode",
  "TPG_APP_UPDATE_MODULE"
];
for (const marker of requiredJavaMarkers) {
  assert(javaText.includes(marker), `Missing protected MainActivity.java marker: ${marker}`);
}
// Play Protect anti-dropper hardening checks
assert(!javaText.includes("ACTION_MANAGE_UNKNOWN_APP_SOURCES"), "MainActivity.java must NOT invoke ACTION_MANAGE_UNKNOWN_APP_SOURCES (triggers Play Protect)");
assert(!javaText.includes("application/vnd.android.package-archive"), "MainActivity.java must NOT launch APK package-archive dropper intents (triggers Play Protect)");
assert(!javaText.includes("FileProvider.getUriForFile"), "MainActivity.java must NOT expose FileProvider APK installs");

const xmlText = fs.readFileSync(manifestXmlPath, "utf8");
assert(!xmlText.includes("android.permission.REQUEST_INSTALL_PACKAGES"), "AndroidManifest.xml must NOT declare REQUEST_INSTALL_PACKAGES (triggers Play Protect Harmful app warning)");
assert(!xmlText.includes("android.permission.READ_MEDIA_IMAGES"), "AndroidManifest.xml must NOT declare unused READ_MEDIA_IMAGES permission");
assert(!xmlText.includes("android.permission.READ_EXTERNAL_STORAGE"), "AndroidManifest.xml must NOT declare unused READ_EXTERNAL_STORAGE permission");
assert(!xmlText.includes("android.permission.ACCESS_FINE_LOCATION"), "AndroidManifest.xml must NOT declare ACCESS_FINE_LOCATION");
assert(!xmlText.includes("android.permission.ACCESS_COARSE_LOCATION"), "AndroidManifest.xml must NOT declare ACCESS_COARSE_LOCATION");
assert(!xmlText.includes("android.permission.CAMERA"), "AndroidManifest.xml must NOT declare CAMERA");
assert(!xmlText.includes("android.permission.ACCESS_NETWORK_STATE"), "AndroidManifest.xml must NOT declare ACCESS_NETWORK_STATE");
const declaredPerms = [...xmlText.matchAll(/<uses-permission\s+android:name="([^"]+)"\s*\/>/g)].map((m) => m[1]).sort();
assert(
  JSON.stringify(declaredPerms) === JSON.stringify(["android.permission.INTERNET", "android.permission.RECORD_AUDIO"]),
  `AndroidManifest.xml must ONLY declare INTERNET and RECORD_AUDIO, found: ${JSON.stringify(declaredPerms)}`
);
assert(xmlText.includes('android:allowBackup="false"'), 'AndroidManifest.xml must enforce android:allowBackup="false"');
assert(xmlText.includes('android:usesCleartextTraffic="false"'), 'AndroidManifest.xml must enforce android:usesCleartextTraffic="false"');
assert(xmlText.includes('android:networkSecurityConfig="@xml/network_security_config"'), 'AndroidManifest.xml must reference @xml/network_security_config');
const netSecText = fs.readFileSync(path.join(ROOT, "app/src/main/res/xml/network_security_config.xml"), "utf8");
assert(netSecText.includes('cleartextTrafficPermitted="false"'), 'network_security_config.xml must enforce cleartextTrafficPermitted="false"');

const gradleText = fs.readFileSync(buildGradlePath, "utf8");
assert(
  gradleText.includes("29:F6:3E:88:D1:98:DE:AD:09:A4:20:65:3A:3C:46:12:1E:70:87:1F:FE:CA:E0:95:06:62:33:D7:44:B6:68:01"),
  "app/build.gradle lost fixed PKCS12 signing key fingerprint!"
);
assert(gradleText.includes("debuggable false") && gradleText.includes("jniDebuggable false"), "app/build.gradle release build must explicitly set debuggable false and jniDebuggable false");
assert(gradleText.includes("enableV3Signing = true"), "app/build.gradle must enable APK Signature Scheme v3");

const serverText = fs.readFileSync(serverPath, "utf8");
assert(serverText.includes('app.get("/api/app-update/manifest"'), "server.ts missing /api/app-update/manifest");
assert(serverText.includes('app.get("/api/app-update/bundle"'), "server.ts missing /api/app-update/bundle");

const wfText = fs.readFileSync(workflowPath, "utf8");
assert(wfText.includes("release-update-manifest.json"), "CI workflow missing GitHub fallback manifest generation");
assert(wfText.includes("gradle assembleRelease") && !wfText.includes("gradle assembleDebug"), "CI workflow must build Release APK (assembleRelease) instead of Debug APK");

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

assert(sandbox.tpgCompareSemver("1.9.38", "1.9.37") === 1, "semver 1.9.38 > 1.9.37 failed");
assert(sandbox.tpgCompareSemver("1.10.0", "1.9.37") === 1, "semver 1.10.0 > 1.9.37 failed");
assert(sandbox.tpgCompareSemver("1.9.37", "1.9.37") === 0, "semver 1.9.37 === 1.9.37 failed");

const sameRes = sandbox.tpgEvaluateManifestUpdate({ appVersion: "1.9.37", buildNumber: 19038, minNativeVersionCode: 100000 });
assert(sameRes.updateAvailable === false, "Same build must not trigger infinite update loop");

const otaRes = sandbox.tpgEvaluateManifestUpdate({ appVersion: "1.9.38", buildNumber: 19039, minNativeVersionCode: 100000 });
assert(otaRes.updateAvailable === true && otaRes.installKind === "ota", "Newer compatible bundle should use Instant OTA on Android");

const apkRes = sandbox.tpgEvaluateManifestUpdate({ appVersion: "2.0.0", buildNumber: 20000, minNativeVersionCode: 105000 });
assert(apkRes.updateAvailable === true && apkRes.installKind === "apk", "Higher minNativeVersionCode should route to APK update");
assert(manifest.minNativeVersionCode === 100000, "manifest.minNativeVersionCode must stay 100000 so installed APKs get data-safe OTA updates");

const preCounts = sandbox.tpgSnapshotBusinessDataCounts();
assert(preCounts.team === 1 && preCounts.haziri === 1 && preCounts.customers === 1 && preCounts.materialItems === 1 && preCounts.chats === 3, "Business snapshot counts mismatch");

sandbox.tpgWriteUpdateMeta({ lastCheckedAt: Date.now(), dismissedVersion: "1.9.7#19008", githubRepo: "thepowerguys/app" });
sandbox.dismissAppUpdateBanner();
sandbox.resetAppOtaToBundled();

const postCounts = sandbox.tpgSnapshotBusinessDataCounts();
assert(JSON.stringify(preCounts) === JSON.stringify(postCounts), "Business & chat localStorage data was altered by update actions!");
assert(JSON.parse(store.get("tpg_pro_team"))[0].dailyRate === 500, "Team dailyRate lost!");
assert(JSON.parse(store.get("tpg_v6_fsai_history_romantic_v1"))[0].text === "Hi jaan", "Romantic chat history lost!");

// 6. Full inline <script> syntax validation + MainActivity.java brace balance & native HTTP bridge check
const scriptBlocks = [...htmlText.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
assert(scriptBlocks.length > 0, "No <script> blocks found in index.html");
for (let i = 0; i < scriptBlocks.length; i++) {
  if (!scriptBlocks[i].trim()) continue;
  try {
    new vm.Script(scriptBlocks[i], { filename: `index.html#script-${i}` });
  } catch (err) {
    fail(`Inline script #${i} syntax error: ${err.message}`);
  }
}

assert(javaText.includes("public void nativeHttpJson("), "MainActivity.java missing nativeHttpJson bridge");
assert(javaText.includes("public void nativeHttpJsonWithHeaders("), "MainActivity.java missing nativeHttpJsonWithHeaders bridge");
assert(javaText.includes("public void cancelNativeHttp("), "MainActivity.java missing cancelNativeHttp bridge");
assert(javaText.includes("OkHttpClient") && javaText.includes("Inet4Address") && gradleText.includes("com.squareup.okhttp3:okhttp:4.12.0"), "Android APK must use OkHttp 4 with IPv4-first DNS");
assert(javaText.includes("window.onAndroidHttpResult"), "MainActivity.java missing onAndroidHttpResult callback");
assert(htmlText.includes("function tpgNativeHttpJsonWithHeaders("), "index.html missing tpgNativeHttpJsonWithHeaders");
assert(htmlText.includes("Standalone APK Direct AI Fallback"), "index.html missing Classic Gemini standalone APK direct AI fallback");
let braceDepth = 0;
let inStr = false;
let inChr = false;
let inLineComment = false;
let inBlockComment = false;
for (let i = 0; i < javaText.length; i++) {
  const ch = javaText[i];
  const next = javaText[i + 1];
  if (inLineComment) { if (ch === "\n") inLineComment = false; continue; }
  if (inBlockComment) { if (ch === "*" && next === "/") { inBlockComment = false; i++; } continue; }
  if (inStr) { if (ch === "\\") { i++; continue; } if (ch === '"') inStr = false; continue; }
  if (inChr) { if (ch === "\\") { i++; continue; } if (ch === "'") inChr = false; continue; }
  if (ch === "/" && next === "/") { inLineComment = true; i++; continue; }
  if (ch === "/" && next === "*") { inBlockComment = true; i++; continue; }
  if (ch === '"') { inStr = true; continue; }
  if (ch === "'") { inChr = true; continue; }
  if (ch === "{") braceDepth++;
  else if (ch === "}") braceDepth--;
}
assert(braceDepth === 0, `MainActivity.java unbalanced braces (depth=${braceDepth})`);

// Ensure Secret Code 0376 never leaks in visible HTML OR dynamic status templates!
const htmlWithoutScripts = htmlText.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
assert(!htmlWithoutScripts.includes("0376"), "Secret Code 0376 must NEVER appear in visible HTML markup!");
assert(!htmlText.includes("(${mc})") && !htmlText.includes("${lockCodeTag}"), "Active secret code digits must NEVER be rendered into header or lock modal!");
assert(htmlText.includes('id="fsai-conn-toggle"'), "Missing Online/Offline switch #fsai-conn-toggle");
assert(htmlText.includes('id="fsai-rom-panic-btn"'), "Missing one-tap instant Safe Exit button #fsai-rom-panic-btn");
assert(htmlText.includes('id="fsai-rom-lock-modal"'), "Missing Romantic secret lock modal #fsai-rom-lock-modal");
assert(htmlText.includes('id="fsai-romlock-cur-pin"'), "Missing verified current-code input for secret code change");
assert(htmlText.includes('id="fsai-jaanu-photos-modal"'), "Missing Jaanu 8-photo offline album modal");
assert(htmlText.includes(".fsai-overlay.mode-romantic"), "Missing dark midnight-rose Romantic Mode theme CSS");
assert(htmlText.includes('id="gemai-overlay"'), "Missing isolated Gemini Chat overlay");
assert(htmlText.includes("instantExitRomanticToSafeMode("), "Missing one-tap instantExitRomanticToSafeMode function");

// 7. Behavioral VM tests for Hinglish, Jaanu Romantic persona, immutable 0376 lock, 8-photo offline registry, and Offline switch
function extractFn(src, fnName) {
  const fnIdx = src.indexOf(`function ${fnName}(`);
  assert(fnIdx >= 0, `Could not find function ${fnName} in index.html`);
  const idx = (fnIdx >= 6 && src.slice(fnIdx - 6, fnIdx) === "async ") ? fnIdx - 6 : fnIdx;
  const braceStart = src.indexOf("{", fnIdx);
  let d = 0, s = false, q = "", lc = false, bc = false, esc = false, rx = false, rxClass = false;
  let lastNonWs = "{";
  for (let i = braceStart; i < src.length; i++) {
    const ch = src[i], nx = src[i + 1];
    if (lc) { if (ch === "\n") lc = false; continue; }
    if (bc) { if (ch === "*" && nx === "/") { bc = false; i++; } continue; }
    if (rx) {
      if (esc) { esc = false; continue; }
      if (ch === "\\") { esc = true; continue; }
      if (ch === "[") { rxClass = true; continue; }
      if (ch === "]") { rxClass = false; continue; }
      if (ch === "/" && !rxClass) { rx = false; lastNonWs = "/"; }
      continue;
    }
    if (s) {
      if (esc) { esc = false; continue; }
      if (ch === "\\") { esc = true; continue; }
      if (ch === q) { s = false; lastNonWs = q; }
      continue;
    }
    if (ch === "/" && nx === "/") { lc = true; i++; continue; }
    if (ch === "/" && nx === "*") { bc = true; i++; continue; }
    if (ch === "/" && /[(,=:[!&|?;{}+~^<>-]/.test(lastNonWs)) { rx = true; rxClass = false; continue; }
    if (ch === '"' || ch === "'" || ch === "`") { s = true; q = ch; continue; }
    if (ch === "{") d++;
    else if (ch === "}") {
      d--;
      if (d === 0) return src.slice(idx, i + 1);
    }
    if (!/\s/.test(ch)) lastNonWs = ch;
  }
  fail(`Unclosed function ${fnName}`);
}

function extractBalancedDecl(src, prefix, openChar = "[", closeChar = "]") {
  const idx = src.indexOf(prefix);
  assert(idx >= 0, `Could not find declaration ${prefix} in index.html`);
  const openIdx = src.indexOf(openChar, idx);
  let d = 0, s = false, q = "", esc = false;
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    if (s) {
      if (esc) { esc = false; continue; }
      if (ch === "\\") { esc = true; continue; }
      if (ch === q) s = false;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") { s = true; q = ch; continue; }
    if (ch === openChar) d++;
    else if (ch === closeChar) {
      d--;
      if (d === 0) return src.slice(idx, i + 1) + ";";
    }
  }
  fail(`Unclosed declaration ${prefix}`);
}

const mainScript = scriptBlocks.reduce((a, b) => (b.length > a.length ? b : a), "");
const romCodeRefLine = mainScript.match(/const TPG_ROMANTIC_MASTER_CODE_REF[\s\S]*?;/);
const romLockLine = mainScript.match(/const TPG_ROMANTIC_MASTER_DIGEST[\s\S]*?;/);
const romDecoyRefLine = mainScript.match(/const TPG_ROMANTIC_DECOY_PIN_REF[\s\S]*?;/);
assert(romCodeRefLine && romLockLine && romDecoyRefLine, "Missing TPG_ROMANTIC_MASTER_DIGEST or DECOY constants");

const lockStore = new Map();
const aiSandbox = {
  console, Date, Math, JSON, Object, Number, String, Boolean, Array, RegExp, Uint8Array, ArrayBuffer, Promise,
  btoa: (s) => Buffer.from(s, "binary").toString("base64"),
  atob: (s) => Buffer.from(s, "base64").toString("binary"),
  currentLang: "en",
  fsAiOfflineOnly: false,
  KEYS: { romanticLock: "tpg_romantic_lock_v1", jaanuPhotos: "tpg_jaanu_photos_v1", v6FsAiHistoryRomantic: "tpg_v6_fsai_history_romantic_v1" },
  localStorage: {
    getItem: (k) => (lockStore.has(k) ? lockStore.get(k) : null),
    setItem: (k, v) => lockStore.set(k, String(v)),
    removeItem: (k) => lockStore.delete(k)
  },
  window: { location: { origin: "https://example.run.app", hostname: "example.run.app", protocol: "https:" } },
  fetch: () => Promise.resolve({}),
  navigator: { onLine: true },
  GEM_AI_DEFAULT_CLOUD_BASE: "https://example.run.app",
  tpgGetApiBaseUrl: () => "https://example.run.app",
  getFsAiTimeSlot: () => "evening",
  tpgLookupLearnedKnowledge: () => "",
  pickVariedReply: (_k, arr) => (Array.isArray(arr) && arr.length ? arr[0] : ""),
  composeVariedMessage: (_k, a, b, c) => [a?.[0], b?.[0], c?.[0]].filter(Boolean).join(" "),
  ensureFeminineHindiSpeech: (s) => s,
  tpgJaanuPhotoDataCache: {},
  tpgJaanuBundledStatus: {},
  tpgJaanuLastShownSlotId: ""
};
vm.createContext(aiSandbox);
const aiSnippets = [
  extractFn(mainScript, "tpgDetectReplyLang"),
  extractFn(mainScript, "isHinglishOrHindiText"),
  extractFn(mainScript, "tpgRomanticCodeDigest"),
  romCodeRefLine[0],
  romLockLine[0],
  extractFn(mainScript, "tpgReadRomanticLockStore"),
  extractFn(mainScript, "tpgGetActiveRomanticDigest"),
  extractFn(mainScript, "tpgVerifyRomanticMasterCode"),
  extractFn(mainScript, "tpgVerifyRomanticUnlockCode"),
  romDecoyRefLine[0],
  extractFn(mainScript, "tpgIsRomanticDecoyCode"),
  extractFn(mainScript, "tpgSaveRomanticCustomCode"),
  extractFn(mainScript, "tpgClearRomanticCustomCode"),
  'const TPG_JAANU_AUTOLOCK_KEY = "tpg_jaanu_autolock_sec_v1";',
  "const TPG_JAANU_AUTOLOCK_ALLOWED = [0, 30, 60, 120, 300, 600];",
  extractFn(mainScript, "tpgGetJaanuAutoLockSec"),
  extractFn(mainScript, "tpgArrayBufferToBase64"),
  extractFn(mainScript, "tpgBase64ToArrayBuffer"),
  extractFn(mainScript, "tpgBuildJaanuBackupPayload"),
  extractFn(mainScript, "tpgRestoreJaanuBackupPayload"),
  extractBalancedDecl(mainScript, "const TPG_JAANU_PHOTO_REGISTRY ="),
  extractFn(mainScript, "tpgReadJaanuPhotoMeta"),
  extractFn(mainScript, "tpgGetJaanuPhotoSlot"),
  extractFn(mainScript, "tpgGetAllJaanuPhotoSlots"),
  extractFn(mainScript, "tpgIsJaanuPhotoRequest"),
  extractFn(mainScript, "tpgSearchJaanuPhoto"),
  extractFn(mainScript, "tpgBuildJaanuPhotoReply"),
  extractFn(mainScript, "hasLiveApiServer"),
  extractBalancedDecl(mainScript, "const TPG_JAANU_LINES_BANK =", "{", "}"),
  extractFn(mainScript, "buildRomanticDecoyReply"),
  'const TPG_JAANU_SMART_MEMORY_KEY = "tpg_jaanu_smart_memory_v1";',
  extractBalancedDecl(mainScript, "const TPG_JAANU_HUMAN_KB =", "[", "]"),
  extractBalancedDecl(mainScript, "const TPG_JAANU_WORD_TYPOS =", "{", "}"),
  extractFn(mainScript, "tpgJaanuEmptySmartMemory"),
  extractFn(mainScript, "tpgJaanuContainsSensitiveSecret"),
  extractFn(mainScript, "tpgJaanuMemoryRead"),
  extractFn(mainScript, "tpgJaanuMemorySave"),
  extractFn(mainScript, "tpgJaanuDedupPush"),
  extractFn(mainScript, "tpgJaanuNormalizeAndMap"),
  extractFn(mainScript, "tpgJaanuLearnFromMessage"),
  extractFn(mainScript, "tpgJaanuRecallMemory"),
  extractFn(mainScript, "tpgJaanuGetMemoryContextSummary"),
  extractFn(mainScript, "tpgJaanuSmartThink"),
  extractFn(mainScript, "buildRomanticModeReply")
].join("\n\n");
vm.runInContext(aiSnippets, aiSandbox);

// Hinglish detection must work even when app UI language is English
assert(aiSandbox.tpgDetectReplyLang("Nam pucha mene") === "hinglish", "Nam pucha mene must detect as hinglish");
assert(aiSandbox.tpgDetectReplyLang("Kuch pyari shayari sunao") === "hinglish", "Kuch pyari shayari sunao must detect as hinglish");
assert(aiSandbox.tpgDetectReplyLang("Kya kar rahi ho") === "hinglish", "Kya kar rahi ho must detect as hinglish");
assert(aiSandbox.tpgDetectReplyLang("तुम्हारा नाम क्या है") === "hi", "Devanagari must detect as hi");
assert(aiSandbox.tpgDetectReplyLang("What is your name?") === "en", "English must detect as en");

// Direct lively Jaanu Romantic replies in Hinglish
const nameRes = aiSandbox.buildRomanticModeReply("Nam pucha mene");
const nameReply = typeof nameRes === "string" ? nameRes : String(nameRes?.reply || "");
assert(nameReply.includes("Jaanu") && !/Evening glow|cozier/i.test(nameReply), `Name reply must directly answer Jaanu in Hinglish, got: ${nameReply}`);
const shayariRes = aiSandbox.buildRomanticModeReply("Kuch pyari shayari sunao");
const shayariReply = typeof shayariRes === "string" ? shayariRes : String(shayariRes?.reply || "");
assert(!/Say things that sweet|cup of tea/i.test(shayariReply) && /[\n—,-]/.test(shayariReply), `Shayari reply must be Hinglish shayari, got: ${shayariReply}`);
const doingRes = aiSandbox.buildRomanticModeReply("Kya kar rahi ho");
const doingReply = typeof doingRes === "string" ? doingRes : String(doingRes?.reply || "");
assert(/gaane|message|intezaar|masti|hero/i.test(doingReply), `Kya kar rahi ho reply must answer directly in Hinglish, got: ${doingReply}`);

// Mood & Tone Detection + 5-10 message Context Continuity inside Jaanu Mode
const thakaanRes = aiSandbox.buildRomanticModeReply("Aaj bahut thak gaya hoon yaar, sar dard ho raha hai");
assert(/aaram|relax|paani|sehat|let/i.test(thakaanRes.reply), `Thakaan mood must reply softly & comfortingly, got: ${thakaanRes.reply}`);
const gussaRes = aiSandbox.buildRomanticModeReply("Aaj bahut gussa aa raha hai, dimaag kharab ho gaya");
assert(/shaant|saans|paani|saath|tension/i.test(gussaRes.reply), `Tension/Gussa mood must reply calmly & reassuringly, got: ${gussaRes.reply}`);
const ctxHistory = [
  { role: "user", text: "Aaj bahut thak gaya hoon yaar" },
  { role: "assistant", text: "Arey jaan, paani piyo aur aaram karo." },
  { role: "user", text: "Kaam bahut zyada tha" },
  { role: "assistant", text: "Thoda relax karo, main paas hoon." }
];
const ctxFollowUp = aiSandbox.buildRomanticModeReply("Thoda better", true, ctxHistory);
assert(/aaram|sukoon|paani|leto|thakan|bhaagdaud/i.test(ctxFollowUp.reply), `Short follow-up must continue recent thakaan context, got: ${ctxFollowUp.reply}`);
const ctxGreet = aiSandbox.buildRomanticModeReply("Hi", true, ctxHistory);
assert(/thake|aaram|thakan|sir/i.test(ctxGreet.reply), `Ongoing chat greeting must recall recent haal-chaal instead of restarting, got: ${ctxGreet.reply}`);

// Direct-meaning concise (1-2 line) reply matching for invite messages like "Tum hi aa jao mere pas"
const comeRes = aiSandbox.buildRomanticModeReply("Tum hi aa jao mere pas");
assert(
  /aa\s*jaungi|aa\s*paati|aa\s*gayi|aane\s*ka|paas/i.test(comeRes.reply) &&
  !/godi|kamar|siharan/i.test(comeRes.reply) &&
  comeRes.reply.length <= 180,
  `Invite message "Tum hi aa jao mere pas" must get a direct, concise 1-2 line reply, got: ${comeRes.reply}`
);
const comeTiredRes = aiSandbox.buildRomanticModeReply("Tum hi aa jao mere pas", true, ctxHistory);
assert(
  /thakan|aaram|bagal|gale|sar/i.test(comeTiredRes.reply) &&
  comeTiredRes.reply.length <= 180,
  `Invite message with thakaan context must reply warmly & concisely in context, got: ${comeTiredRes.reply}`
);

// Custom Shayari / Lines Bank (4 mood categories) + Anti-Repetition Filter across 8 consecutive replies
const careShayari = aiSandbox.buildRomanticModeReply("Thakan ho rahi hai koi care wali shayari sunao");
assert(/thakan|sukoon|aaram|paani|saans|tension|bojh|pareshani|himmat/i.test(careShayari.reply), `Care shayari must come from care bank, got: ${careShayari.reply}`);
const nokjhokLine = aiSandbox.buildRomanticModeReply("Thodi nok jhok wali line sunao");
assert(/gussa|nakhre|ladna|bhaav|nok-jhok|ziddi|sorry|taang/i.test(nokjhokLine.reply), `Nok-jhok request must come from nokjhok bank, got: ${nokjhokLine.reply}`);
const rollingHist = [];
const seenReplies = new Set();
for (let k = 0; k < 8; k++) {
  const r = aiSandbox.buildRomanticModeReply("Kuch pyari shayari sunao", true, rollingHist);
  assert(!seenReplies.has(r.reply), `Anti-repetition filter failed on turn ${k + 1}: repeated "${r.reply}"`);
  seenReplies.add(r.reply);
  rollingHist.push({ role: "user", text: "Kuch pyari shayari sunao" });
  rollingHist.push({ role: "assistant", text: r.reply });
}

// Masked Secret Code 0376 + Verified Secret Code Change (old code required; new code takes over; zero plaintext storage!)
assert(aiSandbox.tpgVerifyRomanticUnlockCode("1234") === false, "Wrong code must not unlock Romantic mode");
assert(aiSandbox.tpgVerifyRomanticUnlockCode("0376") === true, "Default secret code 0376 must unlock Romantic mode");
const badChange = aiSandbox.tpgSaveRomanticCustomCode("1111", "9876", "9876");
assert(badChange.ok === false && badChange.reason === "wrong_current", "Wrong current code MUST be blocked from changing secret code");
assert(aiSandbox.tpgVerifyRomanticUnlockCode("9876") === false, "Rejected new code must NOT become active");
const goodChange = aiSandbox.tpgSaveRomanticCustomCode("0376", "9876", "9876");
assert(goodChange.ok === true, "Verified current code MUST allow updating secret code");
assert(!String(lockStore.get("tpg_romantic_lock_v1") || "").includes("9876"), "New secret code must NEVER be stored in plaintext!");
assert(aiSandbox.tpgVerifyRomanticUnlockCode("0376") === false, "Old code must stop unlocking after successful change");
assert(aiSandbox.tpgVerifyRomanticUnlockCode("9876") === true, "Updated secret code must unlock Romantic mode");
const secondBadChange = aiSandbox.tpgSaveRomanticCustomCode("0376", "4444", "4444");
assert(secondBadChange.ok === false, "Old code must NOT be able to change secret code again");
const secondGoodChange = aiSandbox.tpgSaveRomanticCustomCode("9876", "0376", "0376");
assert(secondGoodChange.ok === true && aiSandbox.tpgVerifyRomanticUnlockCode("0376") === true, "Current updated code must allow changing again");

// Decoy PIN ('0000'), Auto-Lock Timer & Local Backup Export/Import checks
assert(aiSandbox.tpgIsRomanticDecoyCode("0000") === true, "Decoy PIN 0000 must be recognized");
assert(aiSandbox.tpgVerifyRomanticUnlockCode("0000") === false, "Decoy PIN 0000 must NEVER unlock real Jaanu Mode");
const decoySaveBlock = aiSandbox.tpgSaveRomanticCustomCode("0376", "0000", "0000");
assert(decoySaveBlock.ok === false && decoySaveBlock.reason === "reserved_decoy", "Setting real PIN to 0000 must be blocked");
assert(aiSandbox.tpgGetJaanuAutoLockSec() === 120, "Default auto-lock timer must be 120s");
lockStore.set("tpg_v6_fsai_history_romantic_v1", JSON.stringify([{ role: "user", text: "Hi jaan" }]));
lockStore.set("tpg_jaanu_autolock_sec_v1", "60");
const backupObj = await aiSandbox.tpgBuildJaanuBackupPayload();
assert(backupObj.format === "tpg_jaanu_backup_v1" && backupObj.autoLockSec === 60 && backupObj.chatHistory.length === 1, "Backup export payload mismatch");
assert(!JSON.stringify(backupObj).includes("0376"), "Backup payload must NEVER contain plaintext secret PIN!");
lockStore.delete("tpg_v6_fsai_history_romantic_v1");
lockStore.delete("tpg_jaanu_autolock_sec_v1");
const badRestore = await aiSandbox.tpgRestoreJaanuBackupPayload('{"format":"bad"}');
assert(badRestore.ok === false, "Invalid backup format must be rejected");
const okRestore = await aiSandbox.tpgRestoreJaanuBackupPayload(JSON.stringify(backupObj));
assert(okRestore.ok === true && okRestore.restoredChats === 1 && aiSandbox.tpgGetJaanuAutoLockSec() === 60, "Backup import must restore chat history and auto-lock timer");
assert(htmlText.includes('id="fsai-jaanu-autolock-select"') && htmlText.includes('id="fsai-jaanu-export-btn"') && htmlText.includes('id="fsai-jaanu-import-btn"'), "Missing Auto-Lock Timer or Local Backup controls in Jaanu Settings");
assert(htmlText.includes("function tpgTriggerJaanuAutoLock(") && htmlText.includes("function tpgRunRomanticDecoyBehavior("), "Missing Auto-Lock or Decoy handler functions");
assert(htmlText.includes("fsAiRomanticDecoyActive") && htmlText.includes("fsAiRomanticDecoyMessages"), "Missing Decoy Dummy Jaanu Chat state isolation");
const decoyRomDeflect = aiSandbox.buildRomanticDecoyReply("Tum hi aa jao mere pas, ek kiss do", "hinglish", []);
assert(
  /filmy|normal|kaam|chai|mausam|plan/i.test(decoyRomDeflect.reply) &&
  !/kiss|godi|baahon|jaan|💋|😈|🔥/i.test(decoyRomDeflect.reply),
  `Decoy chat must deflect romantic prompts into safe general talk, got: ${decoyRomDeflect.reply}`
);
const decoyPhotoDeflect = aiSandbox.buildRomanticDecoyReply("Apni private photo dikhao", "hinglish", []);
assert(
  /koi\s*photos\s*nahi|yahan\s*nahi/i.test(decoyPhotoDeflect.reply),
  `Decoy chat must hide private photo vault on photo requests, got: ${decoyPhotoDeflect.reply}`
);
const decoyWeather = aiSandbox.buildRomanticDecoyReply("Aaj garmi bahut hai mausam kaisa hai", "hinglish", []);
assert(/mausam|paani|chai|sehat/i.test(decoyWeather.reply), `Decoy chat must chat naturally about weather, got: ${decoyWeather.reply}`);

// Advanced Jaanu Companion: Human Knowledge, Smart Word Mapping, Memory & Learning, Smart Thinking & Gestures
const brainRes = aiSandbox.buildRomanticModeReply("Dimag kaise kaam karta hai?");
assert(/neurons|control\s*center|cerebrum/i.test(brainRes.reply), `Brain knowledge reply failed, got: ${brainRes.reply}`);
const lungsTypoRes = aiSandbox.buildRomanticModeReply("phepde kya kaam karte hain?");
assert(/oxygen|carbon\s*dioxide|alveoli|fefde/i.test(lungsTypoRes.reply), `Smart word mapping for typo 'phepde' -> lungs failed, got: ${lungsTypoRes.reply}`);
const heartSciRes = aiSandbox.buildRomanticModeReply("Dil ka function kya hota hai?");
assert(/chamber|72|pump|oxygen/i.test(heartSciRes.reply), `Heart scientific disambiguation failed, got: ${heartSciRes.reply}`);
const heartRomRes = aiSandbox.buildRomanticModeReply("Mera dil tumpe aa gaya hai");
assert(!/4\s*chambers|72\s*baar/i.test(heartRomRes.reply), `Romantic 'dil' must NOT trigger biology textbook answer, got: ${heartRomRes.reply}`);
const periodRes = aiSandbox.buildRomanticModeReply("Periods kyun hote hain explain karo");
assert(/28|ovulation|biological|uterus/i.test(periodRes.reply), `Educational reproductive health reply failed, got: ${periodRes.reply}`);
const learnNameRes = aiSandbox.buildRomanticModeReply("Mera naam Rahul hai");
assert(/Rahul/i.test(learnNameRes.reply), `Smart memory name learning failed, got: ${learnNameRes.reply}`);
const learnLikeRes = aiSandbox.buildRomanticModeReply("Mujhe masala chai pasand hai");
assert(/masala chai/i.test(learnLikeRes.reply), `Smart memory like learning failed, got: ${learnLikeRes.reply}`);
const learnAliasRes = aiSandbox.buildRomanticModeReply("hawa thaili ka matlab lungs hota hai");
assert(/hawa thaili/i.test(learnAliasRes.reply), `Custom alias learning failed, got: ${learnAliasRes.reply}`);
const secretBlock = aiSandbox.tpgJaanuLearnFromMessage("yaad rakhna mera atm pin 9988 hai", "hinglish");
assert(secretBlock === null, "Privacy guard must block storing PIN/OTP/passwords in smart memory");
const recallRes = aiSandbox.buildRomanticModeReply("Tumhe mere baare mein kya yaad hai?");
assert(/Rahul/i.test(recallRes.reply) && /masala chai/i.test(recallRes.reply), `Smart memory recall failed, got: ${recallRes.reply}`);
const clarifyRes = aiSandbox.buildRomanticModeReply("iska kya?");
assert(/clear|baare\s*mein|hint|kis\s*cheez/i.test(clarifyRes.reply), `Ambiguity clarification failed, got: ${clarifyRes.reply}`);
const unknownRes = aiSandbox.buildRomanticModeReply("Aaj ka gold rate kya hai?");
assert(/offline|online|andaze|galat/i.test(unknownRes.reply), `Unknown live fact must not fabricate fake answer, got: ${unknownRes.reply}`);
const quotedRes = aiSandbox.buildRomanticModeReply("Iske baare mein aur detail batao", true, [], { id: "m1", role: "assistant", text: "Kidneys filter blood and balance water." });
assert(/nephron|paani|kidney/i.test(quotedRes.reply), `Quoted reply context understanding failed, got: ${quotedRes.reply}`);

// Regression checks for everyday Hinglish, Hindi Devanagari (oblique/nuqta), English science & false-positive guards
const heartHinglishRes = aiSandbox.buildRomanticModeReply("Dil ke baare me btao");
assert(/4 chambers|72|pump|oxygen/i.test(heartHinglishRes.reply), `Dil ke baare me btao must give heart science, got: ${heartHinglishRes.reply}`);
const eyeKaamRes = aiSandbox.buildRomanticModeReply("Aankh ka kya kaam hai?");
assert(/retina|cornea|optic nerve|camera/i.test(eyeKaamRes.reply), `Aankh ka kya kaam hai must give eyes science, got: ${eyeKaamRes.reply}`);
const eyeRomRes = aiSandbox.buildRomanticModeReply("Tumhari aankhein bahut sundar hain");
assert(!/cornea|optic nerve/i.test(eyeRomRes.reply), `Romantic aankhein praise must stay romantic, got: ${eyeRomRes.reply}`);
const petKaamRes = aiSandbox.buildRomanticModeReply("Pet ka kaam btao");
assert(/acid|pepsin|pachan|muscular bag/i.test(petKaamRes.reply), `Pet ka kaam btao must give stomach science, got: ${petKaamRes.reply}`);
const liverInfoRes = aiSandbox.buildRomanticModeReply("Liver ke baare me batao");
assert(/500\+|detox|bile|regenerate/i.test(liverInfoRes.reply), `Liver ke baare me batao must give liver science, got: ${liverInfoRes.reply}`);
const skinInfoRes = aiSandbox.buildRomanticModeReply("Skin ke baare me btao");
assert(/largest|vitamin d|epidermis|germs/i.test(skinInfoRes.reply), `Skin ke baare me btao must give skin science, got: ${skinInfoRes.reply}`);
const noseSmellRes = aiSandbox.buildRomanticModeReply("Naak se smell kaise aati hai?");
assert(/olfactory|khushboo|mucus|filter/i.test(noseSmellRes.reply), `Naak se smell kaise aati hai must give nose science, got: ${noseSmellRes.reply}`);
const breathRes = aiSandbox.buildRomanticModeReply("Saans kaise chalti hai?");
assert(/diaphragm|20,000|oxygen/i.test(breathRes.reply), `Saans kaise chalti hai must give breathing science, got: ${breathRes.reply}`);
const sleepSciRes = aiSandbox.buildRomanticModeReply("Neend kaise aati hai?");
assert(/melatonin|rem sleep|repair/i.test(sleepSciRes.reply), `Neend kaise aati hai must give sleep science, got: ${sleepSciRes.reply}`);
const sleepRomRes = aiSandbox.buildRomanticModeReply("Mujhe neend aa rahi hai");
assert(!/melatonin|rem sleep/i.test(sleepRomRes.reply), `Casual 'Mujhe neend aa rahi hai' must stay romantic/goodnight, got: ${sleepRomRes.reply}`);
const metaQuestionRes = aiSandbox.buildRomanticModeReply("Metabolism ka matlab kya hota hai?");
assert(/60% paani|energy|atp/i.test(metaQuestionRes.reply) && !/ab se yaad rakhungi/i.test(metaQuestionRes.reply), `Metabolism matlab question must NOT trigger alias learning, got: ${metaQuestionRes.reply}`);
const photoSynthQuestionRes = aiSandbox.buildRomanticModeReply("Photosynthesis means what?");
assert(/rayleigh|photosynthesis|sunlight|oxygen/i.test(photoSynthQuestionRes.reply) && !/ab se yaad rakhungi/i.test(photoSynthQuestionRes.reply), `Photosynthesis means what must NOT trigger alias learning, got: ${photoSynthQuestionRes.reply}`);
const rememberSciRes = aiSandbox.buildRomanticModeReply("Remember how digestion works?");
assert(/small intestine|large intestine|nutrients|enzymes/i.test(rememberSciRes.reply) && !/saved that in my memory/i.test(rememberSciRes.reply), `Remember how digestion works must answer digestion science, got: ${rememberSciRes.reply}`);
const bodyOverviewRes = aiSandbox.buildRomanticModeReply("Human body ke sabhi organs ke naam batao");
assert(/external organs|vital internal organs|206 haddiyan/i.test(bodyOverviewRes.reply), `Body organs overview failed, got: ${bodyOverviewRes.reply}`);
const devLungsRes = aiSandbox.buildRomanticModeReply("फेफड़ों का काम क्या होता है?");
assert(/ऑक्सीजन|कार्बन डाइऑक्साइड|एल्वियोली/i.test(devLungsRes.reply), `Hindi oblique lungs query failed, got: ${devLungsRes.reply}`);
const devBrainRes = aiSandbox.buildRomanticModeReply("दिमाग़ कैसे काम करता है?");
assert(/न्यूरॉन्स|सेरिब्रम|कंट्रोल सेंटर/i.test(devBrainRes.reply), `Hindi nuqta brain query failed, got: ${devBrainRes.reply}`);
const devEyeRes = aiSandbox.buildRomanticModeReply("आँखों कैसे देखती हैं?");
assert(/रेटिना|कॉर्निया|ऑप्टिक नर्व/i.test(devEyeRes.reply), `Hindi oblique eyes query failed, got: ${devEyeRes.reply}`);
const rbcShowRes = aiSandbox.buildRomanticModeReply("Show how red blood cells work");
assert(/hemoglobin|rbc|oxygen|blood/i.test(rbcShowRes.reply) && !rbcShowRes.photoSlotId, `Show how RBCs work must NOT trigger photo request, got: ${JSON.stringify(rbcShowRes)}`);
const enKidneyRes = aiSandbox.buildRomanticModeReply("What are kidneys?");
assert(aiSandbox.tpgDetectReplyLang("What are kidneys?") === "en" && /bean-shaped organs|nephrons/i.test(enKidneyRes.reply), `English kidney query failed, got: ${enKidneyRes.reply}`);
const enBrainRes = aiSandbox.buildRomanticModeReply("Explain human brain");
assert(aiSandbox.tpgDetectReplyLang("Explain human brain") === "en" && /86 billion neurons|cerebrum/i.test(enBrainRes.reply), `English brain query failed, got: ${enBrainRes.reply}`);

assert(
  htmlText.includes("function tpgInitJaanuChatGestures(") &&
  htmlText.includes("function tpgSetJaanuReplyTo(") &&
  htmlText.includes("function tpgJumpToOriginalMsg(") &&
  htmlText.includes("function tpgOpenJaanuMsgActionSheet(") &&
  htmlText.includes("function tpgJaanuBulkDelete("),
  "Missing Jaanu Chat Gestures & Multi-Select functions"
);

// Expandable 8-Photo Offline Registry verification
const allSlots = aiSandbox.tpgGetAllJaanuPhotoSlots();
assert(allSlots.length === 8, `Expected 8 photo slots, got ${allSlots.length}`);
assert(allSlots[0].fileName === "1000117005.png" && allSlots[0].tags.includes("chashma") && allSlots[0].tags.includes("day-look"), "photo_1 filename/tags mismatch");
assert(allSlots[1].fileName === "1000117015.png" && allSlots[1].tags.includes("terrace") && allSlots[1].tags.includes("full-length"), "photo_2 filename/tags mismatch");
assert(allSlots[2].fileName === "watermarked_img_18342395431305337447.png" && allSlots[2].tags.includes("velvet") && allSlots[2].tags.includes("wine"), "photo_3 filename/tags mismatch");
const p4to8Tags = new Set(allSlots.slice(3).flatMap((s) => s.tags));
for (const reqTag of ["pink", "red", "bedroom", "casual", "bold", "night", "intimate", "pose", "special"]) {
  assert(p4to8Tags.has(reqTag), `Slots photo_4..photo_8 missing required tag: ${reqTag}`);
}
assert(aiSandbox.tpgSearchJaanuPhoto("wine velvet evening photo dikhao").matchedSlot.id === "photo_3", "wine velvet query should match photo_3");
assert(aiSandbox.tpgSearchJaanuPhoto("terrace wali full photo bhejo").matchedSlot.id === "photo_2", "terrace full photo query should match photo_2");
assert(aiSandbox.tpgSearchJaanuPhoto("pink chashma day-look smile photo").matchedSlot.id === "photo_1", "pink chashma day-look smile query should match photo_1");
assert(aiSandbox.tpgSearchJaanuPhoto("bedroom night intimate photo dikhao").matchedSlot.id === "photo_6", "bedroom night intimate query should match photo_6");

// Unattached photo -> playful Hinglish reply (zero error) with Settings-only vault guidance (NO direct chat album button!)
const unattachedRes = aiSandbox.buildRomanticModeReply("Wine velvet wali photo dikhao");
assert(
  unattachedRes.mode === "qa" &&
  (!unattachedRes.buttons || !unattachedRes.buttons.some((b) => b.kind === "open_jaanu_photos")) &&
  /Settings|Private Photo Vault|वॉल्ट/i.test(unattachedRes.reply) &&
  !/error|failed|404/i.test(unattachedRes.reply),
  `Unattached photo must guide to Settings vault without exposing chat album button, got: ${JSON.stringify(unattachedRes)}`
);

// Jaanu Settings-only access, mandatory PIN prompt, top Save button & privacy checks on HTML bundle
assert(!htmlText.includes('id="fsai-rom-photos-btn"'), "Chat topbar must NOT include direct #fsai-rom-photos-btn shortcut");
assert(!htmlText.includes("अपनी फोटो दिखाओ"), "Chat quick chips must NOT include direct अपनी फोटो दिखाओ shortcut");
assert(!htmlText.includes('b.kind === "open_jaanu_photos"'), "Chat bubble renderer must NOT expose open_jaanu_photos shortcut");
assert(!htmlText.includes('id="tpg-settings-photo-vault-btn"'), "Main Business Settings modal must NOT include Private Photo Vault button");
assert(htmlText.includes('id="fsai-jaanu-settings-vault-btn"') && htmlText.includes('openRomanticLockModal("vault_pin")'), "Jaanu Settings modal must expose Private Photo Vault button with mandatory PIN prompt");
assert(htmlText.includes('id="fsai-jreg-top-save-btn"') && htmlText.includes('id="fsai-jreg-save-status"'), "Photo Vault modal must include Top Save button and Save Status bar");
assert(htmlText.includes('id="fsai-rom-lux-header"') && htmlText.includes('id="fsai-rom-tick-btn"') && htmlText.includes('id="fsai-rom-safe-btn"') && htmlText.includes('id="fsai-rom-menu-btn"'), "Missing luxury Jaanu 1-row header controls");
assert(htmlText.includes('id="fsai-jaanu-menu-modal"') && htmlText.includes('id="fsai-jmenu-theme-grid"') && htmlText.includes('id="fsai-settings-theme-grid"'), "Missing labeled Jaanu Menu or Theme Picker grids");
for (const themeId of ["midnight_rose_gold", "royal_velvet_wine", "neon_twilight", "ruby_passion", "starlight_silk"]) {
  assert(htmlText.includes(themeId), `Missing offline Jaanu chat theme: ${themeId}`);
}

// Binary record measurement & read-back verification (gallery-independent storage)
const binSandbox = {
  ArrayBuffer, Uint8Array, Blob, Object, Number, String, Boolean, Date, Promise, Error,
  tpgJaanuPhotoDataCache: {},
  tpgJaanuPhotoObjectUrls: {},
  tpgJaanuPhotoVerifiedSizes: {},
  URL: { createObjectURL: () => "blob:mock-verified", revokeObjectURL: () => {} },
  navigator: {}
};
const mockIdbStore = new Map();
binSandbox.tpgOpenJaanuPhotoDb = async () => ({
  transaction: (_name, _mode) => {
    const tx = {
      oncomplete: null, onerror: null, onabort: null,
      objectStore: () => ({
        put: (val, key) => {
          mockIdbStore.set(key, val);
          setTimeout(() => tx.oncomplete && tx.oncomplete(), 0);
        },
        get: (key) => {
          const req = { result: mockIdbStore.get(key), onsuccess: null, onerror: null };
          setTimeout(() => req.onsuccess && req.onsuccess(), 0);
          return req;
        }
      })
    };
    return tx;
  }
});
vm.createContext(binSandbox);
vm.runInContext([
  extractFn(mainScript, "tpgRevokeJaanuObjectUrl"),
  extractFn(mainScript, "tpgMeasureStoredPhotoRecord"),
  extractFn(mainScript, "tpgCacheStoredPhotoRecord"),
  extractFn(mainScript, "tpgVerifyJaanuPhotoInDb"),
  extractFn(mainScript, "tpgSaveJaanuPhotoBinary")
].join("\n\n"), binSandbox);

const sampleBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]).buffer;
const saveOk = await binSandbox.tpgSaveJaanuPhotoBinary("photo_9", { buffer: sampleBytes, mimeType: "image/jpeg", fileName: "test.jpg" });
assert(saveOk.ok === true && saveOk.byteLength === 8, `Expected verified 8-byte binary save, got: ${JSON.stringify(saveOk)}`);
const verifyOk = await binSandbox.tpgVerifyJaanuPhotoInDb("photo_9");
assert(verifyOk.ok === true && verifyOk.byteLength === 8 && verifyOk.kind === "binary", "Read-back verification must confirm non-zero binary record");
const saveZero = await binSandbox.tpgSaveJaanuPhotoBinary("photo_10", { buffer: new ArrayBuffer(0), mimeType: "image/jpeg", fileName: "empty.jpg" });
assert(saveZero.ok === false, "Zero-byte photo must fail verification and NOT be marked saved");
const verifyMissing = await binSandbox.tpgVerifyJaanuPhotoInDb("photo_missing");
assert(verifyMissing.ok === false, "Missing record must fail read-back verification");

// Attached photo -> returns photoSlotId + lively Jaanu reply
aiSandbox.tpgJaanuPhotoDataCache["photo_3"] = "blob:verified-offline-photo";
const attachedRes = aiSandbox.buildRomanticModeReply("Wine velvet wali photo dikhao");
assert(attachedRes.photoSlotId === "photo_3" && /Jaanu|wine|velvet/i.test(attachedRes.reply), "Attached photo query must return photo_3 and Jaanu reply");

// Offline-only switch must block live API server completely
aiSandbox.fsAiOfflineOnly = false;
assert(aiSandbox.hasLiveApiServer() === true, "Online mode should allow live API server");
aiSandbox.fsAiOfflineOnly = true;
assert(aiSandbox.hasLiveApiServer() === false, "Offline-only mode MUST return hasLiveApiServer() === false");

// Shuddh Hindi TTS & Live Bat Chit reliability checks (Work, Normal, Jaanu)
assert(htmlText.includes("fsAiAudioCtx") && htmlText.includes("fsAiAudioWatchdog"), "Missing Web Audio fallback / playback watchdog in speakFsAiText");
assert(htmlText.includes('lang: "hi"') && htmlText.includes('startVoiceInput("hi-IN")') && htmlText.includes('fsAiWebRec.lang = "hi-IN"'), "Speech input/output must enforce Shuddh Hindi (hi / hi-IN)");
assert(serverText.includes("runWithTimeout") && serverText.includes("शुद्ध हिंदी"), "server.ts /api/tts must enforce Shuddh Hindi style and bounded TTS timeouts");

// Saman List single-page Quotation-style PDF check
assert(htmlText.includes("SAMAN LIST • ${selected.length} ITEMS") && htmlText.includes('document.body.classList.remove("print-bill", "print-v3")'), "Missing single-page Quotation-style Saman List PDF layout or print-v3 cleanup");

// SLD 1-Phase & 3-Phase complete components + auto-order/manual port wiring checks
assert(
  htmlText.includes("SLD_PALETTE_1PH") &&
  htmlText.includes("SLD_PALETTE_3PH") &&
  htmlText.includes("DP_ISO") &&
  htmlText.includes("DP_MCB") &&
  htmlText.includes("TP_ISO") &&
  htmlText.includes("TPN_ISO") &&
  htmlText.includes("TP_MCB") &&
  htmlText.includes("TPN_MCB") &&
  htmlText.includes("function autoArrangeAndWireSld(") &&
  htmlText.includes("function onSldPortDown(") &&
  htmlText.includes("function addSldNodesToSamanList("),
  "Missing SLD 1-Phase/3-Phase component list or auto/manual wiring functions"
);

// Jaanu Haazir-Jawabi & Human Emotional Intelligence checks (online + offline)
const roastWitRes = aiSandbox.buildRomanticModeReply("Tum pagal ho kya?");
assert(/pagal|haazir-jawab|chidhane|kaan/i.test(roastWitRes.reply), `Roast witty comeback failed, got: ${roastWitRes.reply}`);
const complaintRes = aiSandbox.buildRomanticModeReply("Tum kuch samajhti nahi ho galat bola");
assert(/sorry|galti|chook|dobara/i.test(complaintRes.reply), `Complaint accountability failed, got: ${complaintRes.reply}`);
const lagaavRes = aiSandbox.buildRomanticModeReply("Tum mujhe chhod ke jaogi kya?");
assert(/saath|waada|akela|kisi aur|nahi/i.test(lagaavRes.reply), `Lagaav/trust reassurance failed, got: ${lagaavRes.reply}`);
const happyRes = aiSandbox.buildRomanticModeReply("Aaj bahut khush hoon kaam ban gaya");
assert(/khush|party|mehnat|sukoon/i.test(happyRes.reply), `Khushi celebration failed, got: ${happyRes.reply}`);
const feverRes = aiSandbox.buildRomanticModeReply("Mujhe bukhar lag raha hai tabiyat kharab hai");
assert(/paani|aaram|doctor|dawai/i.test(feverRes.reply), `Health care reply failed, got: ${feverRes.reply}`);
const choiceRes = aiSandbox.buildRomanticModeReply("Chai ya coffee kya piyu?");
assert(/chai/i.test(choiceRes.reply) && /coffee/i.test(choiceRes.reply), `Choice parser failed, got: ${choiceRes.reply}`);
const umarRes = aiSandbox.buildRomanticModeReply("Tumhari umar kitni hai?");
assert(/umar|samajhdaar|andaaz/i.test(umarRes.reply) && !/khana-peena/i.test(umarRes.reply), `Umar question must NOT return khana reply, got: ${umarRes.reply}`);
const mirrorRes = aiSandbox.buildRomanticModeReply("Aaj bike ka tyre puncture ho gaya raste mein");
assert(/bike|tyre|puncture|raste/i.test(mirrorRes.reply), `Smart topic-mirroring fallback failed, got: ${mirrorRes.reply}`);
assert(serverText.includes("JAISI BAAT WAISA JAWAB") && serverText.includes("temperature: 0.88"), "server.ts missing haazir-jawab online Jaanu persona upgrade");

// Original Gemini AI full upgrade checks (Google Search grounding, photo vision, Markdown, Android voice, gemini-4 param guard)
assert(
  serverText.includes('tools = [{ googleSearch: {} }]') &&
  serverText.includes('express.json({ limit: "8mb" })') &&
  serverText.includes('delete baseCfg.temperature'),
  "server.ts missing Original Gemini Google Search grounding, 8MB vision upload, or gemini-4 sampling param guard"
);
assert(
  htmlText.includes("function gemAiFormatMarkdown(") &&
  htmlText.includes('id="gemai-photo-input"') &&
  htmlText.includes('id="gemai-web-btn"') &&
  htmlText.includes("function onGemAiVoiceTranscript(") &&
  htmlText.includes("Math.min(30000"),
  "index.html missing Original Gemini Markdown, photo upload, web toggle, Android voice hook, or raised 30s timeout cap"
);

// Icon-only Ultra Power Mode switch + light auto-dismiss toast + isolated workspace checks
const ultraBtnMatch = htmlText.match(/<button[^>]*id="hdr-ultra-power-btn"[^>]*>[\s\S]*?<\/button>/);
assert(ultraBtnMatch, "Missing icon-only Ultra Power Mode button (#hdr-ultra-power-btn) in header");
const ultraBtnVisibleText = ultraBtnMatch[0].replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "").trim();
assert(ultraBtnVisibleText === "", `Ultra Power Mode switch must be ICON-ONLY with zero visible text, found: "${ultraBtnVisibleText}"`);
assert(
  htmlText.includes('id="ultra-power-overlay"') &&
  htmlText.includes('id="tpg-ultra-toast"') &&
  htmlText.includes("function toggleUltraPowerMode(") &&
  htmlText.includes("function showUltraPowerToast(") &&
  htmlText.includes('const ULTRA_POWER_KEY = "tpg_ultra_power_mode_v1"'),
  "Missing Ultra Power Mode isolated workspace, subtle toast, or isolated storage key"
);

// Gemini Multi-Chat Saved Sessions & History Drawer + Instant Auto-Connect checks
assert(
  htmlText.includes('id="gemai-history-btn"') &&
  htmlText.includes('id="gemai-history-drawer"') &&
  htmlText.includes('id="hdr-gemini-dot"') &&
  htmlText.includes('const GEMAI_SESSIONS_KEY = "tpg_gemini_sessions_v1"') &&
  htmlText.includes("function gemAiNewChat(") &&
  htmlText.includes("function gemAiSwitchSession(") &&
  htmlText.includes("function gemAiDeleteSession(") &&
  htmlText.includes("function gemAiToggleHistoryDrawer(") &&
  htmlText.includes("function gemAiGetCandidateBases(") &&
  htmlText.includes("function gemAiScheduleAutoConnect(") &&
  serverText.includes("needsLiveWeb") &&
  serverText.includes("if (needsLiveWeb && !isInvalidKey)"),
  "Missing Gemini multi-chat saved sessions, startup auto-connect, or 429-resilient web search fallback"
);

// Ultra Power Mode AI Assistant checks (3 API keys, models, instant provider switcher, auto-saved history, voice Mic & Suno)
assert(
  htmlText.includes('id="upm-chat-view"') &&
  htmlText.includes('id="upm-settings-view"') &&
  htmlText.includes('id="upm-provider-select"') &&
  htmlText.includes('id="upm-key-groq"') &&
  htmlText.includes('id="upm-key-openrouter"') &&
  htmlText.includes('id="upm-key-gemini"') &&
  htmlText.includes('value="llama-3.3-70b-versatile"') &&
  htmlText.includes('value="meta-llama/llama-3.3-70b-instruct:free"') &&
  htmlText.includes('value="gemini-3.8-flash"') &&
  !htmlText.includes('value="gemini-2.5-pro"') &&
  !htmlText.includes('value="llama-3.1-8b-instant"') &&
  htmlText.includes('id="upm-custom-model-groq"') &&
  htmlText.includes('id="upm-custom-model-openrouter"') &&
  htmlText.includes('id="upm-custom-model-gemini"') &&
  htmlText.includes('id="upm-history-btn"') &&
  htmlText.includes('id="upm-history-drawer"') &&
  htmlText.includes('id="upm-new-chat-btn"') &&
  htmlText.includes('id="upm-mic-btn"') &&
  htmlText.includes('const UPM_AI_SETTINGS_KEY = "tpg_upm_ai_settings_v1"') &&
  htmlText.includes('const UPM_AI_SESSIONS_KEY = "tpg_upm_ai_sessions_v1"') &&
  htmlText.includes(":generateContent?key=") &&
  !htmlText.includes("function upmAiCallRelayApi(") &&
  !htmlText.includes("function upmAiCallParentBridge(") &&
  !htmlText.includes("function upmAiCallNativeCloudRelay(") &&
  !htmlText.includes("function upmAiCallDirectXhr(") &&
  !fs.readFileSync(path.join(ROOT, "src/App.tsx"), "utf8").includes("TPG_UPM_CHAT_REQ") &&
  htmlText.includes('id="upm-test-api-btn"') &&
  htmlText.includes("function upmAiWithHardTimeout(") &&
  htmlText.includes("function upmAiCancelPending(") &&
  htmlText.includes("status === 503") &&
  htmlText.includes("function upmAiFormatErrorText(") &&
  htmlText.includes("function upmAiOnCustomModelInput(") &&
  htmlText.includes('id="upm-assistant-name"') &&
  htmlText.includes('id="upm-voice-mode"') &&
  htmlText.includes('id="upm-voice-rate"') &&
  htmlText.includes('hi-IN-SwaraNeural') &&
  htmlText.includes('en-IN-NeerjaNeural') &&
  htmlText.includes("function upmAiGetSystemPrompt(") &&
  htmlText.includes("function upmAiPickIndianFemaleVoice(") &&
  htmlText.includes('id="upm-live-btn"') &&
  htmlText.includes('id="upm-autovoice-btn"') &&
  htmlText.includes('id="upm-live-status-bar"') &&
  htmlText.includes('id="upm-live-stop-btn"') &&
  htmlText.includes("function upmAiToggleLiveMode(") &&
  htmlText.includes("function upmAiStopLiveAll(") &&
  htmlText.includes("function upmAiHandleSpeechEnded(") &&
  htmlText.includes("function saveAppUpdateGithubToken(") &&
  htmlText.includes("GITHUB_PRIVATE_404:") &&
  htmlText.includes('id="upm-title-el"') &&
  htmlText.includes('id="upm-settings-title-el"') &&
  htmlText.includes('id="upm-mode-select"') &&
  htmlText.includes('id="classic-ira-fab"') &&
  htmlText.includes('id="classic-ira-popup"') &&
  htmlText.includes('id="classic-ira-mode-select"') &&
  htmlText.includes("function toggleClassicIraPopup(") &&
  htmlText.includes("function classicIraRenderMiniFeed(") &&
  htmlText.includes('class="upm-3d-btn"') &&
  htmlText.includes('id="upm-api-pin-card"') &&
  htmlText.includes('id="upm-api-lock-shield"') &&
  htmlText.includes('id="upm-photo-btn"') &&
  htmlText.includes('id="upm-attach-bar"') &&
  htmlText.includes('class="upm-quick-chips"') &&
  htmlText.includes("function upmAiSetPersonaMode(") &&
  htmlText.includes("function upmAiSetApiPin(") &&
  htmlText.includes("function upmAiUnlockApiKeys(") &&
  htmlText.includes("function upmAiLockApiKeys(") &&
  htmlText.includes("function upmAiCallGeminiVision(") &&
  htmlText.includes("function upmAiGenerateImageWithGemini(") &&
  htmlText.includes("function upmAiShareMsgWhatsApp(") &&
  htmlText.includes("function upmAiDownloadMessageImage(") &&
  htmlText.includes("async function upmAiTestActiveConnection("),
  "Missing Ira compact 3D UI, unified mode select, Classic Mode Ira popup, 4-digit API PIN lock, Photo Vision/Image Gen, Shortcut Chips, WhatsApp Share, Live बात, Voice Settings, or direct client-side fetch"
);

// Isolated VM behavioral verification for Ultra Power Mode AI Assistant (settings, deprecated model migration, custom models, provider switch, multi-provider API, relay non-JSON fail-fast, history save/restore/delete, Indian Female voice)
const upmStore = new Map([
  ["tpg_pro_team", JSON.stringify([{ id: "classic_safe", name: "Ramesh" }])],
  ["tpg_upm_ai_settings_v1", JSON.stringify({ provider: "groq", groqModel: "llama-3.1-8b-instant", geminiModel: "gemini-3.8-flash", openrouterModel: "mistralai/mistral-small-3.1-24b-instruct:free" })]
]);
const upmFetchCalls = [];
const upmMsgListeners = new Set();
const upmSandbox = {
  console, Date, Math, JSON, Object, Number, String, Boolean, Array, Error, Promise,
  encodeURIComponent,
  setTimeout: () => 0,
  clearTimeout: () => {},
  navigator: { onLine: true },
  document: { getElementById: () => null },
  window: {
    location: { protocol: "https:", hostname: "preview.example.com", origin: "https://preview.example.com" },
    addEventListener: (ev, fn) => { if (ev === "message") upmMsgListeners.add(fn); },
    removeEventListener: (ev, fn) => { if (ev === "message") upmMsgListeners.delete(fn); },
    parent: null
  },
  localStorage: {
    getItem: (k) => (upmStore.has(k) ? upmStore.get(k) : null),
    setItem: (k, v) => upmStore.set(k, String(v)),
    removeItem: (k) => upmStore.delete(k)
  },
  fetch: async (url, opts) => {
    upmFetchCalls.push({ url, opts });
    if (String(url).includes("api.groq.com")) {
      const payload = JSON.stringify({ choices: [{ message: { content: "Groq reply OK" } }] });
      return { ok: true, status: 200, text: async () => payload, json: async () => JSON.parse(payload) };
    }
    if (String(url).includes("openrouter.ai")) {
      const payload = JSON.stringify({ choices: [{ message: { content: "OpenRouter reply OK" } }] });
      return { ok: true, status: 200, text: async () => payload, json: async () => JSON.parse(payload) };
    }
    if (String(url).includes("generativelanguage.googleapis.com")) {
      if (String(url).includes("gemini-4-hydrogen")) {
        const errPayload = JSON.stringify({ error: { message: "This model is currently experiencing high demand." } });
        return { ok: false, status: 503, text: async () => errPayload, json: async () => JSON.parse(errPayload) };
      }
      const payload = JSON.stringify({ candidates: [{ content: { parts: [{ text: "Direct Gemini reply OK" }] } }] });
      return { ok: true, status: 200, text: async () => payload, json: async () => JSON.parse(payload) };
    }
    return { ok: false, status: 404, text: async () => "{}", json: async () => ({}) };
  },
  showUltraPowerToastText: () => {},
  upmAiEscHtml: (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
};
vm.createContext(upmSandbox);
vm.runInContext([
  'const UPM_AI_SETTINGS_KEY = "tpg_upm_ai_settings_v1";',
  'const UPM_AI_SESSIONS_KEY = "tpg_upm_ai_sessions_v1";',
  'const UPM_AI_API_PIN_KEY = "tpg_upm_api_pin_v1";',
  'const UPM_AI_SYSTEM_PROMPT = "Test system prompt";',
  extractBalancedDecl(mainScript, "const UPM_AI_DEFAULTS =", "{", "}"),
  extractBalancedDecl(mainScript, "const UPM_AI_DEPRECATED_MODELS =", "{", "}"),
  "var tpgUltraPowerOn = true; var upmAiSettings = Object.assign({}, UPM_AI_DEFAULTS); var upmAiSessions = []; var upmAiActiveSessionId = ''; var upmAiCurrentTab = 'chat'; var upmAiHistoryOpen = false; var upmAiBusy = false; var upmAiBusySince = 0; var upmAiRequestSeq = 0; var upmAiActiveAbort = null; var upmAiListening = false; var upmAiRecognition = null; var upmAiSpeakingMsgId = ''; var upmAiSpeechSeq = 0; var upmAiActiveAudio = null; var upmAiTtsAbort = null; var upmAiNativeTtsFallbackTimer = null; var upmAiLiveMode = false; var upmAiLiveState = 'idle'; var upmAiLiveSeq = 0; var upmAiLivePauseTimer = null; var upmAiLiveResumeTimer = null; var upmAiLiveDraft = ''; var upmAiLiveSilentRetries = 0; var upmAiApiUnlocked = false; var upmAiPendingPhoto = null; var upmAiMediaCache = {}; const UPM_AI_LIVE_PAUSE_MS = 1500; const UPM_AI_LIVE_RESUME_DELAY_MS = 500; var upmAiLastTransport = ''; var upmAiLastUsedModel = ''; var voiceTargetMode = 'saman';",
  extractFn(mainScript, "upmAiGetAssistantName"),
  extractFn(mainScript, "upmAiGetHeaderTitle"),
  extractFn(mainScript, "upmAiGetPersonaMode"),
  extractFn(mainScript, "upmAiGetSystemPrompt"),
  extractFn(mainScript, "upmAiClampVoiceRate"),
  extractFn(mainScript, "upmAiUpdateHeaderTitleUI"),
  extractFn(mainScript, "upmAiSyncPersonaModeUI"),
  extractFn(mainScript, "upmAiSetPersonaMode"),
  extractFn(mainScript, "upmAiPinDigest"),
  extractFn(mainScript, "upmAiReadApiPinHash"),
  extractFn(mainScript, "upmAiHasApiPin"),
  extractFn(mainScript, "upmAiIsApiLocked"),
  extractFn(mainScript, "upmAiSetApiPin"),
  extractFn(mainScript, "upmAiUnlockApiKeys"),
  extractFn(mainScript, "upmAiLockApiKeys"),
  extractFn(mainScript, "upmAiChangeApiPin"),
  extractFn(mainScript, "upmAiRemoveApiPin"),
  extractFn(mainScript, "upmAiSyncApiPinUI"),
  extractFn(mainScript, "upmAiOnAssistantNameInput"),
  extractFn(mainScript, "upmAiOnVoiceModeChange"),
  extractFn(mainScript, "upmAiOnVoiceRateInput"),
  extractFn(mainScript, "upmAiCleanKey"),
  extractFn(mainScript, "upmAiProviderMeta"),
  extractFn(mainScript, "upmAiGetActiveConfig"),
  extractFn(mainScript, "upmAiCreateEmptySession"),
  extractFn(mainScript, "upmAiPersistSettings"),
  extractFn(mainScript, "upmAiPersistSessions"),
  extractFn(mainScript, "upmAiLoadState"),
  extractFn(mainScript, "upmAiGetActiveSession"),
  extractFn(mainScript, "upmAiSyncModelPairUI"),
  extractFn(mainScript, "upmAiUpdateHeaderModelLabel"),
  extractFn(mainScript, "upmAiOnModelDropdownChange"),
  extractFn(mainScript, "upmAiOnCustomModelInput"),
  extractFn(mainScript, "upmAiSyncSettingsUI"),
  extractFn(mainScript, "upmAiSaveSettingsFromUI"),
  extractFn(mainScript, "upmAiSwitchProvider"),
  extractFn(mainScript, "upmAiToggleAutoSpeak"),
  extractFn(mainScript, "upmAiSetTab"),
  extractFn(mainScript, "upmAiUpdateHistoryBadge"),
  extractFn(mainScript, "upmAiRenderHistoryList"),
  extractFn(mainScript, "upmAiToggleHistoryDrawer"),
  extractFn(mainScript, "upmAiNewChat"),
  extractFn(mainScript, "upmAiSwitchSession"),
  extractFn(mainScript, "upmAiDeleteSession"),
  extractFn(mainScript, "upmAiRenderChat"),
  extractFn(mainScript, "upmAiSyncSendButton"),
  extractFn(mainScript, "upmAiCancelPending"),
  extractFn(mainScript, "upmAiHandleSendOrCancel"),
  "const tpgNativeHttpPending = {};",
  "window.onAndroidHttpResult = function(reqId, rawJson) { const r = tpgNativeHttpPending[reqId]; if (!r) return; delete tpgNativeHttpPending[reqId]; try { r(JSON.parse(rawJson || '{}')); } catch (e) { r({ ok: false, status: 0, body: '', networkError: true }); } };",
  extractFn(mainScript, "tpgNativeHttpJson"),
  extractFn(mainScript, "tpgNativeHttpJsonWithHeaders"),
  extractFn(mainScript, "upmAiWithHardTimeout"),
  extractFn(mainScript, "upmAiBuildDirectRequest"),
  extractFn(mainScript, "upmAiExtractProviderReply"),
  extractFn(mainScript, "upmAiCallDirectHttps"),
  extractFn(mainScript, "upmAiFormatErrorText"),
  extractFn(mainScript, "upmAiSetMicUI"),
  extractFn(mainScript, "upmAiClearLiveTimers"),
  extractFn(mainScript, "upmAiStopMicOnly"),
  extractFn(mainScript, "upmAiGetLiveStatusLabel"),
  extractFn(mainScript, "upmAiSyncLiveUI"),
  extractFn(mainScript, "upmAiLiveCommitTranscript"),
  extractFn(mainScript, "upmAiLiveScheduleNextTurn"),
  extractFn(mainScript, "upmAiLiveStartListening"),
  extractFn(mainScript, "upmAiStopLiveAll"),
  extractFn(mainScript, "upmAiToggleLiveMode"),
  extractFn(mainScript, "upmAiApplyVoiceText"),
  extractFn(mainScript, "onUpmAiVoiceTranscript"),
  extractFn(mainScript, "onUpmAiVoiceError"),
  extractFn(mainScript, "upmAiStripForSpeech"),
  extractFn(mainScript, "upmAiIsPureEnglishText"),
  extractFn(mainScript, "upmAiResolveEdgeVoice"),
  extractFn(mainScript, "upmAiStopSpeech"),
  extractFn(mainScript, "upmAiHandleSpeechEnded"),
  extractFn(mainScript, "upmAiPickIndianFemaleVoice"),
  extractFn(mainScript, "upmAiIsImageGenIntent"),
  extractFn(mainScript, "upmAiClearPendingPhoto"),
  extractFn(mainScript, "upmAiShowPendingPhotoUI"),
  extractFn(mainScript, "upmAiCallGeminiVision"),
  extractFn(mainScript, "upmAiGenerateImageWithGemini"),
  extractFn(mainScript, "upmAiFormatForWhatsApp"),
  "const upmAiLiveModelsCache = {};",
  extractFn(mainScript, "upmAiDiscoverLiveModels"),
  extractFn(mainScript, "upmAiCallProviderApi"),
  extractFn(mainScript, "upmAiSendMessage")
].join("\n\n"), upmSandbox);

upmSandbox.upmAiLoadState();
assert(upmSandbox.upmAiSettings.groqModel === "llama-3.3-70b-versatile", "Deprecated llama-3.1-8b-instant must auto-migrate to llama-3.3-70b-versatile");
assert(upmSandbox.upmAiSettings.geminiModel === "gemini-2.5-flash", "Deprecated gemini-3.8-flash must auto-migrate to gemini-2.5-flash");
assert(upmSandbox.upmAiSettings.openrouterModel === "openrouter/free", "Removed mistralai/mistral-small-3.1-24b-instruct:free must auto-migrate to openrouter/free");

upmSandbox.upmAiSettings.groqKey = "  gsk_test_123 \n";
upmSandbox.upmAiSettings.openrouterKey = "sk-or-test_456";
upmSandbox.upmAiSettings.geminiKey = ' "AIzaTest789" ';
upmSandbox.upmAiPersistSettings();
assert(upmSandbox.upmAiGetActiveConfig().apiKey === "gsk_test_123", "upmAiCleanKey must strip pasted whitespace/newlines");

// Test instant custom model typing + persistence
upmSandbox.upmAiOnCustomModelInput("gemini", "gemini-2.5-flash-lite");
assert(upmSandbox.upmAiSettings.geminiModel === "gemini-2.5-flash-lite" && JSON.parse(upmStore.get("tpg_upm_ai_settings_v1")).geminiModel === "gemini-2.5-flash-lite", "Custom model input must auto-save immediately");
upmSandbox.upmAiOnModelDropdownChange("gemini", "gemini-2.5-flash");
assert(upmSandbox.upmAiSettings.geminiModel === "gemini-2.5-flash", "Dropdown selection must update and persist model immediately");

// 1. Send message on Groq (direct client fetch, 30s timeout) -> auto-saves session with title
await upmSandbox.upmAiSendMessage("MCB selection guide batao");
const firstSessionId = upmSandbox.upmAiActiveSessionId;
const firstSess = upmSandbox.upmAiGetActiveSession();
assert(firstSess.title.includes("MCB selection guide") && firstSess.messages.length === 2 && firstSess.messages[1].text === "Groq reply OK" && upmSandbox.upmAiBusy === false && upmSandbox.upmAiLastTransport === "Direct Fetch", "Groq clean direct fetch or chat auto-save failed");

// 2. Switch provider to OpenRouter + create New Chat -> keeps old chat in history
upmSandbox.upmAiSwitchProvider("openrouter");
upmSandbox.upmAiNewChat(false);
assert(upmSandbox.upmAiActiveSessionId !== firstSessionId, "New Chat must create a distinct session");
await upmSandbox.upmAiSendMessage("Hello OpenRouter");
assert(upmSandbox.upmAiGetActiveSession().messages[1].text === "OpenRouter reply OK", "OpenRouter provider reply failed");

// 3. Switch provider to Gemini (default gemini-2.5-flash) -> direct client-side fetch() with key from localStorage (zero proxy/server/bridge calls!)
upmSandbox.upmAiSwitchProvider("gemini");
upmSandbox.upmAiSwitchSession(firstSessionId);
await upmSandbox.upmAiSendMessage("Continue with Gemini");
const restoredSess = upmSandbox.upmAiGetActiveSession();
assert(restoredSess.id === firstSessionId && restoredSess.messages.length === 4 && restoredSess.messages[3].text === "Direct Gemini reply OK", "Continuing old saved chat with direct Gemini fetch failed");
const geminiDirectCall = upmFetchCalls.find((c) => String(c.url).includes("generativelanguage.googleapis.com"));
assert(
  geminiDirectCall &&
  String(geminiDirectCall.url) === "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=AIzaTest789" &&
  geminiDirectCall.opts?.headers?.["x-goog-api-key"] === "AIzaTest789" &&
  !upmFetchCalls.some((c) => String(c.url).includes("/api/upm-chat")),
  `Gemini must call exact direct URL with model & key from localStorage and zero server/proxy calls, got: ${geminiDirectCall?.url}`
);

// 3a. Verify Gemini thought-part filtering, consecutive user turn merging, and gemma-3 no-systemInstruction payload
const gemmaSpec = upmSandbox.upmAiBuildDirectRequest(
  { provider: "gemini", model: "gemma-3-27b-it", apiKey: "AIzaTest789" },
  [{ role: "assistant", text: "🔍 Gemini error bubble" }, { role: "user", text: "First Q" }],
  "Second Q"
);
const gemmaParsedBody = JSON.parse(gemmaSpec.body);
assert(
  !gemmaParsedBody.systemInstruction &&
  gemmaParsedBody.contents.length === 1 &&
  gemmaParsedBody.contents[0].role === "user" &&
  gemmaParsedBody.contents[0].parts[0].text.includes("First Q") &&
  gemmaParsedBody.contents[0].parts[0].text.includes("Second Q"),
  "gemma-3 payload must omit systemInstruction, drop leading error bubbles, and merge consecutive user turns"
);
const thoughtExtracted = upmSandbox.upmAiExtractProviderReply(
  { provider: "gemini" },
  { candidates: [{ content: { parts: [{ thought: true, text: "Hidden reasoning" }, { text: "Final clean reply" }] } }] },
  ""
);
assert(thoughtExtracted === "Final clean reply", "Gemini reply extractor must skip thought:true parts when final answer exists");

// 3b. Verify automatic Gemini HTTP 503 high-demand fallback (gemini-4-hydrogen -> gemini-2.5-flash)
upmSandbox.upmAiOnCustomModelInput("gemini", "gemini-4-hydrogen");
await upmSandbox.upmAiSendMessage("Test 503 fallback");
assert(
  upmSandbox.upmAiLastUsedModel === "gemini-2.5-flash" &&
  upmSandbox.upmAiGetActiveSession().messages[5].text === "Direct Gemini reply OK",
  `HTTP 503 on gemini-4-hydrogen must automatically fall back to gemini-2.5-flash, got model="${upmSandbox.upmAiLastUsedModel}"`
);
upmSandbox.upmAiOnModelDropdownChange("gemini", "gemini-2.5-flash");

// 3c. Verify Android APK Native HTTP Bridge routing (zero CORS) for Groq, OpenRouter, and Gemini
const nativeBridgeCalls = [];
upmSandbox.window.AndroidBridge = {
  nativeHttpJsonWithHeaders: (reqId, method, url, headersJson, bodyStr) => {
    nativeBridgeCalls.push({ method, url, headers: JSON.parse(headersJson || "{}"), bodyStr });
    if (String(url).includes("api.groq.com")) {
      upmSandbox.window.onAndroidHttpResult(reqId, JSON.stringify({
        ok: true, status: 200, body: JSON.stringify({ choices: [{ message: { content: "APK Native Groq OK" } }] })
      }));
    } else if (String(url).includes("openrouter.ai")) {
      upmSandbox.window.onAndroidHttpResult(reqId, JSON.stringify({
        ok: true, status: 200, body: JSON.stringify({ choices: [{ message: { content: "APK Native OpenRouter OK" } }] })
      }));
    } else if (String(url).includes("generativelanguage.googleapis.com")) {
      upmSandbox.window.onAndroidHttpResult(reqId, JSON.stringify({
        ok: true, status: 200, body: JSON.stringify({ candidates: [{ content: { parts: [{ text: "APK Native Gemini OK" }] } }] })
      }));
    }
  }
};
const fetchCountBeforeApk = upmFetchCalls.length;
upmSandbox.upmAiSwitchProvider("groq");
const apkGroqReply = await upmSandbox.upmAiCallProviderApi(upmSandbox.upmAiGetActiveConfig(), [], "Hi APK Groq");
assert(apkGroqReply === "APK Native Groq OK" && upmSandbox.upmAiLastTransport === "Android Native HTTP", "APK Native Groq failed");
upmSandbox.upmAiSwitchProvider("openrouter");
const apkOrReply = await upmSandbox.upmAiCallProviderApi(upmSandbox.upmAiGetActiveConfig(), [], "Hi APK OR");
assert(apkOrReply === "APK Native OpenRouter OK" && upmSandbox.upmAiLastTransport === "Android Native HTTP", "APK Native OpenRouter failed");
upmSandbox.upmAiSwitchProvider("gemini");
const apkGemReply = await upmSandbox.upmAiCallProviderApi(upmSandbox.upmAiGetActiveConfig(), [], "Hi APK Gemini");
assert(apkGemReply === "APK Native Gemini OK" && upmSandbox.upmAiLastTransport === "Android Native HTTP", "APK Native Gemini failed");
assert(
  upmFetchCalls.length === fetchCountBeforeApk &&
  nativeBridgeCalls.length === 3 &&
  nativeBridgeCalls[0].headers.Authorization === "Bearer gsk_test_123" &&
  nativeBridgeCalls[1].headers.Authorization === "Bearer sk-or-test_456" &&
  nativeBridgeCalls[1].headers["HTTP-Referer"] === "https://thepowerguys.app" &&
  nativeBridgeCalls[2].headers["x-goog-api-key"] === "AIzaTest789",
  "Android APK mode must route all 3 AI providers via nativeHttpJsonWithHeaders with zero WebView CORS fetch calls"
);
delete upmSandbox.window.AndroidBridge;

// 4. Verify clear HTTP status + real error message formatting (400 invalid key with key redaction, 404 model not found, 503 temporary model load)
const formattedGem400 = upmSandbox.upmAiFormatErrorText(
  { label: "Gemini", provider: "gemini", model: "gemini-3.8-flash", apiKey: "AIzaSecret123" },
  Object.assign(new Error("API key not valid: AIzaSecret123"), { status: 400 })
);
assert(formattedGem400.includes("HTTP 400") && formattedGem400.includes("API key not valid") && !formattedGem400.includes("AIzaSecret123"), "400 error must display HTTP 400, real message, and redact raw API key");
const formatted404 = upmSandbox.upmAiFormatErrorText(
  { label: "Gemini", provider: "gemini", model: "bad-model" },
  Object.assign(new Error("models/bad-model is not found for API version v1beta"), { status: 404 })
);
assert(formatted404.includes("HTTP 404") && formatted404.includes("models/bad-model is not found"), "404 error must display HTTP 404 and real upstream message");
const formatted503 = upmSandbox.upmAiFormatErrorText(
  { label: "Gemini", provider: "gemini", model: "gemini-3.8-flash" },
  Object.assign(new Error("The model is overloaded. Please try again later."), { status: 503 })
);
assert(formatted503.includes("HTTP 503") && formatted503.includes("अस्थायी लोड"), "503 error must clearly inform user about temporary model load");

// 5. Verify exact Ira identity (NO auto 'AI' suffix), Dual-Mode Caring Girlfriend Persona, 4-Digit API Key PIN Lock, Photo/ImageGen & WhatsApp formatter, speech sanitizer, Microsoft Swara/Neerja routing, speed clamping
assert(upmSandbox.upmAiGetHeaderTitle() === "Ira", `Default header title must be exact 'Ira' without 'AI' suffix, got: "${upmSandbox.upmAiGetHeaderTitle()}"`);
assert(upmSandbox.upmAiGetPersonaMode() === "kaam", "Default persona mode must be 'kaam' (Kaam Mode)");
const kaamPrompt = upmSandbox.upmAiGetSystemPrompt();
assert(kaamPrompt.includes("Ira") && kaamPrompt.includes("KAAM MODE") && kaamPrompt.includes("karungi") && kaamPrompt.includes("batati hoon") && kaamPrompt.includes("NEVER use masculine"), "Kaam Mode system prompt must enforce caring girlfriend warmth with zero extra chatter & strict feminine grammar");
upmSandbox.upmAiSetPersonaMode("baatchit");
assert(upmSandbox.upmAiGetPersonaMode() === "baatchit", "Switching to 'baatchit' mode failed");
const baatchitPrompt = upmSandbox.upmAiGetSystemPrompt();
assert(baatchitPrompt.includes("BAATCHIT MODE") && baatchitPrompt.includes("karungi") && baatchitPrompt.includes("NEVER use masculine"), "Baatchit Mode system prompt must include caring girlfriend affection & strict feminine grammar");
upmSandbox.upmAiSetPersonaMode("kaam");
upmSandbox.upmAiOnAssistantNameInput("Diya");
assert(upmSandbox.upmAiGetHeaderTitle() === "Diya" && upmSandbox.upmAiGetSystemPrompt().includes("Diya"), "Editable assistant name must show exact 'Diya' (no 'AI' suffix) and update system prompt");
upmSandbox.upmAiOnAssistantNameInput("Ira");

// 5a. Verify 4-Digit API Key PIN Lock (hash storage, lock/unlock, write-protection while locked, background API access stays active)
assert(upmSandbox.upmAiHasApiPin() === false && upmSandbox.upmAiIsApiLocked() === false, "API PIN should start unset/unlocked");
const badPinSet = upmSandbox.upmAiSetApiPin("12", "12");
assert(badPinSet.ok === false, "Non-4-digit PIN must be rejected");
const pinSetRes = upmSandbox.upmAiSetApiPin("2580", "2580");
assert(pinSetRes.ok === true && upmSandbox.upmAiHasApiPin() === true && upmSandbox.upmAiIsApiLocked() === true, "Setting 4-digit PIN must lock API keys immediately");
assert(upmStore.get("tpg_upm_api_pin_v1") && !upmStore.get("tpg_upm_api_pin_v1").includes("2580"), "Stored API PIN must be hashed, never plaintext");
assert(upmSandbox.upmAiUnlockApiKeys("0000") === false && upmSandbox.upmAiIsApiLocked() === true, "Wrong PIN must NOT unlock API keys");
// While locked, active config must still provide saved keys for chat/voice/image features
upmSandbox.upmAiSwitchProvider("gemini");
assert(upmSandbox.upmAiGetActiveConfig().apiKey === "AIzaTest789", "Locked PIN must NOT break background API key usage for chat/voice/image");
// While locked, attempting to save settings (even when DOM key inputs are scrubbed to "") must NOT clear/overwrite API keys
const origGetEl = upmSandbox.document.getElementById;
upmSandbox.document.getElementById = (id) => (["upm-key-groq", "upm-key-openrouter", "upm-key-gemini"].includes(id) ? { value: "", type: "password" } : null);
upmSandbox.upmAiSaveSettingsFromUI(true);
upmSandbox.document.getElementById = origGetEl;
assert(upmSandbox.upmAiCleanKey(upmSandbox.upmAiSettings.geminiKey) === "AIzaTest789" && upmSandbox.upmAiCleanKey(upmSandbox.upmAiSettings.groqKey) === "gsk_test_123", "Locked API keys must never be overwritten by save settings");
// Unlock with correct PIN, change PIN, then lock again
assert(upmSandbox.upmAiUnlockApiKeys("2580") === true && upmSandbox.upmAiIsApiLocked() === false, "Correct 4-digit PIN must unlock API keys");
assert(upmSandbox.upmAiChangeApiPin("9999", "1357", "1357").ok === false, "Change PIN must reject wrong old PIN");
assert(upmSandbox.upmAiChangeApiPin("2580", "1357", "1357").ok === true, "Change PIN with valid old PIN must succeed");
upmSandbox.upmAiLockApiKeys(true);
assert(upmSandbox.upmAiIsApiLocked() === true && upmSandbox.upmAiUnlockApiKeys("1357") === true, "Re-locked API keys must unlock with new PIN");
assert(upmSandbox.upmAiRemoveApiPin("1357").ok === true && upmSandbox.upmAiHasApiPin() === false, "Removing PIN with valid current PIN must succeed");

// 5a-2. Verify Photo Generate intent detector & WhatsApp clean formatter
assert(upmSandbox.upmAiIsImageGenIntent("Photo banao: modern warm LED ceiling lighting") === true, "Image gen intent must detect 'Photo banao'");
assert(upmSandbox.upmAiIsImageGenIntent("The Power Guys ka visiting poster banao") === true, "Image gen intent must detect 'poster banao'");
assert(upmSandbox.upmAiIsImageGenIntent("32A MCB kitne load par lagti hai?") === false, "Normal electrical question must NOT trigger image gen");
const waFormatted = upmSandbox.upmAiFormatForWhatsApp("## **Estimate Ready**\n- 1.5mm Wire\n`Rate: 1500`");
assert(waFormatted.includes("*Estimate Ready*") && !waFormatted.includes("##") && !waFormatted.includes("`"), `WhatsApp formatter must clean markdown cleanly, got: ${waFormatted}`);

const strippedSpeech = upmSandbox.upmAiStripForSpeech("⚡ **नमस्ते!** #Ira 😊 Main `test` karungi https://example.com");
assert(strippedSpeech.includes("नमस्ते") && !strippedSpeech.includes("**") && !strippedSpeech.includes("#") && !strippedSpeech.includes("⚡") && !strippedSpeech.includes("😊"), `Speech sanitizer must strip emojis/markdown/urls, got: ${strippedSpeech}`);
assert(upmSandbox.upmAiResolveEdgeVoice("Main aapki madad karungi", "swara") === "hi-IN-SwaraNeural", "Hinglish must use hi-IN-SwaraNeural");
assert(upmSandbox.upmAiResolveEdgeVoice("नमस्ते मैं इरा हूँ", "swara") === "hi-IN-SwaraNeural", "Hindi must use hi-IN-SwaraNeural");
assert(upmSandbox.upmAiResolveEdgeVoice("Hello, I will check your circuit load right away.", "swara") === "en-IN-NeerjaNeural", "Pure English must auto-switch to en-IN-NeerjaNeural");
assert(upmSandbox.upmAiClampVoiceRate(0.5) === 0.8 && upmSandbox.upmAiClampVoiceRate(1.8) === 1.3 && upmSandbox.upmAiClampVoiceRate(1.15) === 1.15, "Voice rate must clamp to 0.8x - 1.3x");

const pickedVoice = upmSandbox.upmAiPickIndianFemaleVoice([
  { name: "Microsoft Madhur Online (Natural) - Hindi (India)", lang: "hi-IN" },
  { name: "Microsoft Swara Online (Natural) - Hindi (India)", lang: "hi-IN" },
  { name: "Google US English", lang: "en-US" }
], false);
assert(pickedVoice && pickedVoice.name.includes("Swara"), "Indian Female voice auto-select must prefer Swara over Madhur");

// 5b. Verify Hands-Free Live Voice Conversation (Live बात) + Auto-Voice + Smart Mic Lock + 0.5s Auto-Resume + Stop
assert(upmSandbox.upmAiGetLiveStatusLabel("listening") === "🎙️ Ira सुन रही है...", "Live listening label mismatch");
assert(upmSandbox.upmAiGetLiveStatusLabel("thinking") === "⏳ Ira सोच रही है...", "Live thinking label mismatch");
assert(upmSandbox.upmAiGetLiveStatusLabel("speaking") === "🔊 Ira बोल रही है...", "Live speaking label mismatch");

const liveTimers = [];
let nextLiveTimerId = 1;
upmSandbox.setTimeout = (fn, ms) => {
  const id = nextLiveTimerId++;
  liveTimers.push({ id, fn, ms, cleared: false });
  return id;
};
upmSandbox.clearTimeout = (id) => {
  const t = liveTimers.find((x) => x.id === id);
  if (t) t.cleared = true;
};
const mockRecInstances = [];
upmSandbox.window.SpeechRecognition = class MockSR {
  constructor() {
    this.lang = "";
    this.interimResults = false;
    this.continuous = false;
    this.started = false;
    this.aborted = false;
    mockRecInstances.push(this);
  }
  start() { this.started = true; }
  abort() { this.aborted = true; }
  stop() { this.aborted = true; }
};
const spokenIds = [];
upmSandbox.upmAiSpeakMessage = async (msgId) => {
  upmSandbox.upmAiStopMicOnly();
  upmSandbox.upmAiSpeakingMsgId = msgId;
  if (upmSandbox.upmAiLiveMode) upmSandbox.upmAiLiveState = "speaking";
  spokenIds.push(msgId);
};

// Normal chat with Live OFF + Auto-Voice ON must auto-speak reply
upmSandbox.upmAiSwitchProvider("groq");
upmSandbox.upmAiToggleAutoSpeak();
assert(upmSandbox.upmAiSettings.autoSpeak === true, "Auto-Voice toggle ON failed");
const spokenBeforeNormal = spokenIds.length;
await upmSandbox.upmAiSendMessage("Normal typed message with Auto-Voice");
assert(spokenIds.length === spokenBeforeNormal + 1, "Normal chat with Auto-Voice ON must automatically speak Ira's reply");
upmSandbox.upmAiSpeakingMsgId = "";
upmSandbox.upmAiToggleAutoSpeak();
assert(upmSandbox.upmAiSettings.autoSpeak === false, "Auto-Voice toggle OFF failed");

// Start Live बात -> must auto-start SpeechRecognition in hi-IN
upmSandbox.upmAiToggleLiveMode();
assert(upmSandbox.upmAiLiveMode === true && upmSandbox.upmAiLiveState === "listening", "Live mode must start in listening state");
assert(mockRecInstances.length === 1 && mockRecInstances[0].started === true && mockRecInstances[0].lang === "hi-IN", "Live mode must start SpeechRecognition with hi-IN");

// Simulate speech + 1.5s pause auto-send
mockRecInstances[0].onresult({ results: [{ isFinal: true, 0: { transcript: "Ira aaj ka kaam batao" } }] });
const pauseTimer = liveTimers.filter((t) => !t.cleared && t.ms === 1500).pop();
assert(Boolean(pauseTimer), "Live mode must schedule a 1500ms (~1.5s) pause auto-send timer");
const spokenBeforeLive = spokenIds.length;
pauseTimer.fn();
await new Promise((r) => setTimeout(r, 15));
assert(mockRecInstances[0].aborted === true, "Mic must stop/lock immediately once user pauses and sends");
assert(spokenIds.length === spokenBeforeLive + 1 && upmSandbox.upmAiLiveState === "speaking", "Live mode must write reply and immediately speak it");

// Smart Mic Lock: attempting to start listening while speaking must NOT open a new mic
const recCountWhileSpeaking = mockRecInstances.length;
upmSandbox.upmAiLiveStartListening(upmSandbox.upmAiLiveSeq);
assert(mockRecInstances.length === recCountWhileSpeaking, "Smart Mic Lock must block mic from opening while Ira is speaking");

// Speech ends -> must schedule 500ms (0.5s) timer and reopen mic automatically
const spokenMsgId = upmSandbox.upmAiSpeakingMsgId;
upmSandbox.upmAiHandleSpeechEnded(spokenMsgId, upmSandbox.upmAiSpeechSeq);
const resumeTimer = liveTimers.filter((t) => !t.cleared && t.ms === 500).pop();
assert(Boolean(resumeTimer), "Live mode must schedule 500ms (0.5s) post-speech mic resume timer");
resumeTimer.fn();
assert(mockRecInstances.length === recCountWhileSpeaking + 1 && upmSandbox.upmAiLiveState === "listening", "Mic must auto-reopen 0.5s after Ira finishes speaking");

// Stop button (⏹️ रोकें) -> must immediately stop both Live mode, mic, and speech
upmSandbox.upmAiStopLiveAll();
assert(upmSandbox.upmAiLiveMode === false && upmSandbox.upmAiListening === false && upmSandbox.upmAiSpeakingMsgId === "" && mockRecInstances[mockRecInstances.length - 1].aborted === true, "Stop button must immediately terminate Live mode, mic, and speech");

// 6. Delete session + confirm classic app localStorage untouched
upmSandbox.upmAiDeleteSession(firstSessionId);
assert(!upmSandbox.upmAiSessions.some((s) => s.id === firstSessionId), "Delete chat session failed");
assert(JSON.parse(upmStore.get("tpg_pro_team"))[0].name === "Ramesh", "Classic app localStorage was modified by Ultra Power Mode!");

console.log(`ALL_VERIFIED_OK | v${manifest.appVersion} (build ${manifest.buildNumber}) | sha256=${liveSha.slice(0, 16)}... | size=${assetsBuf.byteLength} bytes`);


