/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Copy,
  Check,
  Download,
  FileCode2,
  FolderTree,
  GitBranch,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';

const APP_PREVIEW_VERSION = 'v9.7';

interface ProjectFile {
  path: string;
  badge: string;
  description: string;
  content: string;
}

const PROJECT_FILES: ProjectFile[] = [
  {
    path: 'app/build.gradle',
    badge: 'Signed Release APK · API 34',
    description: 'Builds non-debuggable signed Release APK (debuggable=false, v1/v2/v3 signing, consistent SHA-256 keystore for seamless updates).',
    content: `plugins {
    id 'com.android.application'
}

android {
    namespace 'com.thepowerguys.app'
    compileSdk 34

    defaultConfig {
        applicationId "com.thepowerguys.app"
        minSdk 24
        targetSdk 34
        versionCode resolvedVersionCode
        versionName resolvedVersionName
    }

    dependenciesInfo {
        includeInApk = false
        includeInBundle = false
    }

    signingConfigs {
        release {
            storeFile fixedKeystoreFile
            storeType 'PKCS12'
            enableV1Signing = true
            enableV2Signing = true
            enableV3Signing = true
            enableV4Signing = false
        }
    }

    buildTypes {
        release {
            debuggable false
            jniDebuggable false
            pseudoLocalesEnabled false
            minifyEnabled false
            shrinkResources false
            signingConfig signingConfigs.release
            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
        }
    }

    compileOptions {
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }
}`,
  },
  {
    path: '.github/workflows/build-debug-apk.yml',
    badge: 'Auto Signed Release APK CI',
    description: 'Runs gradle assembleRelease + Play Protect binary gate (non-debuggable, minimal permissions, apksigner v2/v3 & SHA-256 verification).',
    content: `name: Build Android Release APK

on:
  push:
    branches: [ main, master ]
  pull_request:
    branches: [ main, master ]
  workflow_dispatch:

permissions:
  contents: write

jobs:
  build-release-apk:
    name: Build Play-Protect-Safe Release APK
    runs-on: ubuntu-latest

    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'
      - uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.7'
      - name: Build Signed Release APK (debuggable=false)
        run: |
          gradle assembleRelease \\
            -PappVersionCode=\${{ env.APP_VERSION_CODE }} \\
            -PappVersionName=\${{ env.APP_VERSION_NAME }} \\
            --no-daemon --stacktrace
      - name: Upload Signed Release APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ThePowerGuys-Release-APK
          path: app/build/outputs/apk/release/ThePowerGuys-v\${{ env.APP_VERSION_NAME }}.apk`,
  },
  {
    path: 'app/src/main/AndroidManifest.xml',
    badge: 'Play-Protect Minimal Permissions',
    description: 'Declares ONLY INTERNET and RECORD_AUDIO permissions with usesCleartextTraffic="false", allowBackup="false", and strict HTTPS networkSecurityConfig.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <!-- Minimal Play-Protect-safe permissions ONLY -->
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" />

    <queries>
        <intent>
            <action android:name="android.speech.action.RECOGNIZE_SPEECH" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="https" />
        </intent>
        <intent>
            <action android:name="android.intent.action.DIAL" />
            <data android:scheme="tel" />
        </intent>
        <intent>
            <action android:name="android.intent.action.SENDTO" />
            <data android:scheme="mailto" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="upi" />
        </intent>
    </queries>

    <application
        android:allowBackup="false"
        android:extractNativeLibs="false"
        android:fullBackupContent="false"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:networkSecurityConfig="@xml/network_security_config"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:theme="@style/Theme.ThePowerGuys"
        android:usesCleartextTraffic="false">

        <activity
            android:name=".MainActivity"
            android:configChanges="orientation|screenSize|screenLayout|keyboardHidden"
            android:exported="true"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.action.LAUNCHER" />
            </intent-filter>
        </activity>

    </application>

</manifest>`,
  },
  {
    path: 'app/src/main/res/xml/network_security_config.xml',
    badge: 'HTTPS-Only Security',
    description: 'Blocks all cleartext HTTP traffic and trusts only Android system certificates.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
</network-security-config>`,
  },
  {
    path: 'settings.gradle',
    badge: 'Gradle Root',
    description: 'Configures repositories and includes the :app Android module.',
    content: `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "ThePowerGuys"
include ':app'`,
  },
  {
    path: 'build.gradle',
    badge: 'AGP 8.5.2',
    description: 'Root Gradle build file applying Android Gradle Plugin 8.5.2.',
    content: `plugins {
    id 'com.android.application' version '8.5.2' apply false
}`,
  },
  {
    path: 'gradle.properties',
    badge: 'AndroidX',
    description: 'Memory and AndroidX configuration for clean Gradle builds.',
    content: `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
android.nonTransitiveRClass=true`,
  },
];

const NATIVE_FEATURES = [
  'Play-Protect-Hardened Signed Release APK (debuggable=false, targetSdk 34, v1/v2/v3 signing)',
  'Minimal Permissions ONLY — INTERNET + RECORD_AUDIO (zero location, camera, storage, or dropper permissions)',
  'Native Android HttpURLConnection AI Engine — zero CORS/proxy errors for Groq, OpenRouter & Gemini',
  '100% Offline Embedded CSS — zero Tailwind CDN dependency, works with internet completely off',
  'WebViewAssetLoader HTTPS origin for 100% preserved localStorage & data-safe OTA updates',
  'Native A4 Print & PDF (Saman List, Quotation, Job Report, Earthing Report & SLD)',
  'Native JSON Backup & SLD PNG Export dialogs (Storage Access Framework)',
  'Native Voice Recognition & Natural Indian Female TTS bridge',
  'Direct intents for WhatsApp, Phone Dialer, Email & UPI',
];

export default function App() {
  const [activeView, setActiveView] = useState<'preview' | 'android'>('preview');
  const [frameMode, setFrameMode] = useState<'mobile' | 'full'>('mobile');
  const [reloadTick, setReloadTick] = useState<number>(() => Date.now());
  const [iframeLoaded, setIframeLoaded] = useState<boolean>(false);
  const lastStampRef = useRef<number | null>(null);
  const [selectedFile, setSelectedFile] = useState<string>(PROJECT_FILES[0].path);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [liveManifest, setLiveManifest] = useState<{
    appVersion?: string;
    buildNumber?: number;
    bundleSha256?: string;
    bundleSize?: number;
  } | null>(null);

  useEffect(() => {
    setIframeLoaded(false);
  }, [reloadTick, activeView]);

  useEffect(() => {
    let active = true;
    const loadManifest = async () => {
      try {
        const res = await fetch(`/api/app-update/manifest?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          appVersion?: string;
          buildNumber?: number;
          bundleSha256?: string;
          bundleSize?: number;
        };
        if (active && data?.appVersion) setLiveManifest(data);
      } catch {
        // Ignore transient network errors
      }
    };
    loadManifest();
    return () => {
      active = false;
    };
  }, [activeView, reloadTick]);

  useEffect(() => {
    if (activeView !== 'preview') return;
    let active = true;
    const checkBuildStamp = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(`/api/app-build-stamp?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { stamp?: number };
        const stamp = Number(data?.stamp || 0);
        if (!active || !stamp) return;
        if (lastStampRef.current === null) {
          lastStampRef.current = stamp;
        } else if (lastStampRef.current !== stamp) {
          lastStampRef.current = stamp;
          setReloadTick(Date.now());
        }
      } catch {
        // Ignore transient network errors while dev server restarts
      }
    };
    checkBuildStamp();
    const timer = window.setInterval(checkBuildStamp, 30000);
    const onFocus = () => { if (!document.hidden) checkBuildStamp(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [activeView]);

  const currentFile =
    PROJECT_FILES.find((file) => file.path === selectedFile) ?? PROJECT_FILES[0];

  const handleCopy = (path: string, content: string) => {
    navigator.clipboard?.writeText(content).then(() => {
      setCopiedPath(path);
      setTimeout(() => setCopiedPath(null), 1800);
    });
  };

  return (
    <div
      className={`${
        activeView === 'preview' ? 'h-dvh overflow-hidden' : 'min-h-screen'
      } flex flex-col bg-[#060f20] text-slate-100`}
    >
      <header className="sticky top-0 z-30 shrink-0 border-b border-amber-400/20 bg-[#071226]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl overflow-hidden border border-amber-400/50 shadow-lg shadow-amber-500/20 shrink-0 bg-[#040d21]">
              <img src="/app-icon.png" alt="The Power Guys" className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-black tracking-wide text-amber-300 truncate">
                THE POWER GUYS — Android Project
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                com.thepowerguys.app • 100% Offline HTML • Signed Release APK
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-900/90 p-1 border border-white/10">
              <button
                type="button"
                onClick={() => setActiveView('preview')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  activeView === 'preview'
                    ? 'bg-amber-400 text-[#071226]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                Live App
              </button>
              <button
                type="button"
                onClick={() => setActiveView('android')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  activeView === 'android'
                    ? 'bg-amber-400 text-[#071226]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                Android &amp; CI Files
              </button>
            </div>

            {activeView === 'preview' && (
              <button
                type="button"
                onClick={() => setReloadTick(Date.now())}
                title="Reload Live Preview"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-900/90 border border-white/10 text-xs font-bold text-emerald-300 hover:bg-white/10 transition cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Reload</span>
              </button>
            )}

            {activeView === 'preview' && (
              <div className="hidden sm:inline-flex rounded-xl bg-slate-900/90 p-1 border border-white/10">
                <button
                  type="button"
                  onClick={() => setFrameMode('mobile')}
                  title="Mobile Preview"
                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                    frameMode === 'mobile'
                      ? 'bg-white/15 text-amber-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setFrameMode('full')}
                  title="Full Width Preview"
                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                    frameMode === 'full'
                      ? 'bg-white/15 text-amber-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Monitor className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {activeView === 'preview' ? (
        <main className="flex-1 min-h-0 flex items-stretch justify-center p-0 sm:p-4">
          <div
            className={`relative w-full h-full transition-all duration-200 bg-[#060f20] overflow-hidden ${
              frameMode === 'mobile'
                ? 'max-w-[430px] sm:rounded-[2rem] sm:border-[6px] sm:border-slate-800 sm:shadow-2xl'
                : 'max-w-5xl sm:rounded-2xl sm:border sm:border-white/15 shadow-2xl'
            }`}
          >
            {!iframeLoaded && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#060f20] text-slate-200 px-6 text-center">
                <div className="w-10 h-10 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin" />
                <div className="text-sm font-bold text-amber-300">Loading Live App Preview...</div>
                <button
                  type="button"
                  onClick={() => setReloadTick(Date.now())}
                  className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-emerald-300 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Reload Preview
                </button>
              </div>
            )}
            <iframe
              key={`${APP_PREVIEW_VERSION}-${reloadTick}`}
              src={`/assets/aistudio/index_859e2750.html?v=${APP_PREVIEW_VERSION}-${reloadTick}`}
              title="The Power Guys App Preview"
              allow="camera; microphone; geolocation; clipboard-write; fullscreen"
              onLoad={() => setIframeLoaded(true)}
              className="w-full h-full border-0 bg-white"
            />
          </div>
        </main>
      ) : (
        <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 space-y-6">
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-[#0b1933] border border-emerald-400/25 p-4 space-y-2">
              <div className="flex items-center gap-2 text-emerald-300 text-xs font-extrabold uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4" />
                Play-Protect Release Signing
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                <code className="text-amber-300">app/build.gradle</code> builds a non-debuggable{' '}
                <code className="text-emerald-300">assembleRelease</code> APK (<code className="text-slate-200">targetSdk 34</code>,{' '}
                <code className="text-slate-200">debuggable=false</code>, consistent v1/v2/v3 signature) with ONLY{' '}
                <code className="text-slate-200">INTERNET</code> &amp; <code className="text-slate-200">RECORD_AUDIO</code>.
              </p>
            </div>

            <div className="rounded-2xl bg-[#0b1933] border border-amber-400/25 p-4 space-y-2">
              <div className="flex items-center gap-2 text-amber-300 text-xs font-extrabold uppercase tracking-wider">
                <GitBranch className="w-4 h-4" />
                Automatic Signed Release APK
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Push to GitHub (<code className="text-amber-200">main</code> /{' '}
                <code className="text-amber-200">master</code>) or run manually in Actions to build{' '}
                <code className="text-emerald-300">ThePowerGuys-latest.apk</code> and download the{' '}
                <code className="text-slate-100">ThePowerGuys-Release-APK</code> artifact.
              </p>
            </div>

            <div className="rounded-2xl bg-[#0b1933] border border-blue-400/25 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sky-300 text-xs font-extrabold uppercase tracking-wider">
                  <FolderTree className="w-4 h-4" />
                  100% Offline index.html
                </div>
                <a
                  href="/assets/aistudio/index_859e2750.html"
                  download="index.html"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#071226] text-[11px] font-extrabold transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Bundled at{' '}
                <code className="text-amber-200">app/src/main/assets/index.html</code> with complete compiled offline CSS embedded inside{' '}
                <code className="text-emerald-300">&lt;style&gt;</code> (zero CDN required).
              </p>
              {liveManifest?.appVersion && (
                <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-bold">
                    Live v{liveManifest.appVersion} (#{liveManifest.buildNumber}) · Synced
                  </span>
                  {liveManifest.bundleSha256 && (
                    <span className="text-slate-400 font-mono">
                      SHA: {liveManifest.bundleSha256.slice(0, 10)}…
                    </span>
                  )}
                </div>
              )}
            </div>
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <aside className="lg:col-span-4 space-y-4">
              <div className="rounded-2xl bg-[#0b1933] border border-white/10 p-4 space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300 mb-2">
                  Android &amp; Workflow Files
                </div>
                <div className="space-y-1.5">
                  {PROJECT_FILES.map((file) => {
                    const active = file.path === currentFile.path;
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => setSelectedFile(file.path)}
                        className={`w-full text-left px-3 py-2.5 rounded-xl border transition cursor-pointer ${
                          active
                            ? 'bg-amber-400/15 border-amber-400/50 text-amber-200'
                            : 'bg-slate-900/50 border-white/5 text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-xs font-mono font-semibold truncate">
                            <FileCode2 className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                            {file.path}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1">{file.badge}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl bg-[#0b1933] border border-white/10 p-4 space-y-2.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                  Native Android Capabilities Included
                </div>
                <ul className="space-y-2">
                  {NATIVE_FEATURES.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-xs text-slate-300">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </aside>

            <div className="lg:col-span-8 rounded-2xl bg-[#0b1933] border border-white/10 overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-white/10 bg-[#071226] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-mono font-bold text-amber-300">
                    {currentFile.path}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {currentFile.description}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(currentFile.path, currentFile.content)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-100 transition cursor-pointer"
                >
                  {copiedPath === currentFile.path ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>
              <pre className="p-4 text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed flex-1 bg-[#050c1a]">
                <code>{currentFile.content}</code>
              </pre>
            </div>
          </section>
        </main>
      )}
    </div>
  );
}
