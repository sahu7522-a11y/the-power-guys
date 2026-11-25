/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Copy,
  Check,
  FileCode2,
  FolderTree,
  GitBranch,
  Monitor,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react';

interface ProjectFile {
  path: string;
  badge: string;
  description: string;
  content: string;
}

const PROJECT_FILES: ProjectFile[] = [
  {
    path: 'app/build.gradle',
    badge: 'Default Signing Only',
    description: 'Uses pure default Android debug signing (no custom debug.keystore or debugConfig).',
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
        versionCode 1
        versionName "1.0.0"
    }

    buildTypes {
        release {
            minifyEnabled false
            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
        }
    }

    compileOptions {
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }
}

dependencies {
    implementation 'androidx.appcompat:appcompat:1.7.0'
    implementation 'androidx.webkit:webkit:1.11.0'
    implementation 'com.google.android.material:material:1.12.0'
    implementation 'androidx.activity:activity:1.9.1'
    implementation 'androidx.core:core:1.13.1'
}`,
  },
  {
    path: '.github/workflows/build-debug-apk.yml',
    badge: 'Auto Debug APK CI',
    description: 'Automatically builds app-debug.apk on every push/PR or manual trigger and uploads it as an artifact.',
    content: `name: Build Android Debug APK

on:
  push:
    branches:
      - main
      - master
  pull_request:
    branches:
      - main
      - master
  workflow_dispatch:

jobs:
  build-debug-apk:
    name: Build Debug APK
    runs-on: ubuntu-latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up JDK 17
        uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'

      - name: Set up Gradle 8.7
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.7'

      - name: Build Debug APK
        run: gradle assembleDebug --no-daemon --stacktrace

      - name: Upload Debug APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ThePowerGuys-Debug-APK
          path: app/build/outputs/apk/debug/app-debug.apk
          if-no-files-found: error
          retention-days: 30`,
  },
  {
    path: 'app/src/main/AndroidManifest.xml',
    badge: 'Permissions & Intents',
    description: 'Declares Internet, GPS Location, and package visibility for WhatsApp, Maps, Dialer, Email, and UPI.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />

    <queries>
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
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="geo" />
        </intent>
    </queries>

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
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
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

    </application>

</manifest>`,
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
  'WebViewAssetLoader HTTPS origin for localStorage, GPS & Clipboard',
  'Native A4 Print & Save-as-PDF via Android PrintManager (window.print)',
  'Native JSON Backup File Save dialog (Storage Access Framework)',
  'Gallery Image Picker for Logo, UPI QR, Signature & Seal uploads',
  'Runtime GPS permission flow for 1-Tap Current Location Pin',
  'Direct intents for WhatsApp, Google Maps, Phone Dialer & Email',
  'Adaptive + multi-density PNG launcher icons (mdpi to xxxhdpi)',
  'Default Android debug signing only — zero custom keystore or debugConfig',
];

export default function App() {
  const [activeView, setActiveView] = useState<'preview' | 'android'>('preview');
  const [frameMode, setFrameMode] = useState<'mobile' | 'full'>('mobile');
  const [selectedFile, setSelectedFile] = useState<string>(PROJECT_FILES[0].path);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const currentFile =
    PROJECT_FILES.find((file) => file.path === selectedFile) ?? PROJECT_FILES[0];

  const handleCopy = (path: string, content: string) => {
    navigator.clipboard?.writeText(content).then(() => {
      setCopiedPath(path);
      setTimeout(() => setCopiedPath(null), 1800);
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#060f20] text-slate-100">
      <header className="sticky top-0 z-30 border-b border-amber-400/20 bg-[#071226]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-200 via-amber-400 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-500/20 shrink-0">
              <Zap className="w-5 h-5 text-[#071226] fill-[#071226]" />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-black tracking-wide text-amber-300 truncate">
                THE POWER GUYS — Android Project
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                com.thepowerguys.app • Default Debug Signing • GitHub Actions APK Ready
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
        <main className="flex-1 flex items-stretch justify-center p-0 sm:p-4">
          <div
            className={`w-full transition-all duration-200 bg-white overflow-hidden ${
              frameMode === 'mobile'
                ? 'max-w-[430px] sm:rounded-[2rem] sm:border-[6px] sm:border-slate-800 sm:shadow-2xl h-[calc(100vh-4.25rem)] sm:h-[calc(100vh-6.25rem)]'
                : 'max-w-5xl sm:rounded-2xl sm:border sm:border-white/15 shadow-2xl h-[calc(100vh-4.25rem)] sm:h-[calc(100vh-6.25rem)]'
            }`}
          >
            <iframe
              src="/assets/aistudio/index_859e2750.html"
              title="The Power Guys App Preview"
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
                Debug Signing Verified
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                <code className="text-amber-300">app/build.gradle</code> contains no custom{' '}
                <code className="text-slate-200">debug.keystore</code>,{' '}
                <code className="text-slate-200">debugConfig</code>, or{' '}
                <code className="text-slate-200">signingConfigs</code>. Default Android debug signing is used automatically.
              </p>
            </div>

            <div className="rounded-2xl bg-[#0b1933] border border-amber-400/25 p-4 space-y-2">
              <div className="flex items-center gap-2 text-amber-300 text-xs font-extrabold uppercase tracking-wider">
                <GitBranch className="w-4 h-4" />
                Automatic Debug APK
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Push to GitHub (<code className="text-amber-200">main</code> /{' '}
                <code className="text-amber-200">master</code>) or run manually in Actions to build{' '}
                <code className="text-emerald-300">app-debug.apk</code> and download the{' '}
                <code className="text-slate-100">ThePowerGuys-Debug-APK</code> artifact.
              </p>
            </div>

            <div className="rounded-2xl bg-[#0b1933] border border-blue-400/25 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sky-300 text-xs font-extrabold uppercase tracking-wider">
                <FolderTree className="w-4 h-4" />
                Exact HTML Embedded
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Your complete final app is bundled untouched at{' '}
                <code className="text-amber-200">app/src/main/assets/index.html</code> and bridged to native Android Print, GPS, Gallery, Backup, WhatsApp &amp; Maps.
              </p>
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
