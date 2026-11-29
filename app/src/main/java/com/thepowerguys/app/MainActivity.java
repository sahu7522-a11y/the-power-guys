package com.thepowerguys.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Message;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.speech.RecognizerIntent;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Locale;
import java.util.Set;
import org.json.JSONObject;

public class MainActivity extends AppCompatActivity {

    private static final String APP_URL = "https://appassets.androidplatform.net/assets/index.html";

    private WebView webView;
    private TextToSpeech textToSpeech;
    private boolean ttsReady = false;
    private ValueCallback<Uri[]> filePathCallback;
    private String pendingGeoOrigin;
    private GeolocationPermissions.Callback pendingGeoCallback;
    private PermissionRequest pendingWebPermissionRequest;
    private String pendingBackupContent;
    private byte[] pendingImageBytes;
    private long lastBackPressTime = 0L;

    private final ActivityResultLauncher<Intent> fileChooserLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (filePathCallback == null) {
                    return;
                }
                Uri[] results = null;
                if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                    Intent data = result.getData();
                    if (data.getClipData() != null) {
                        int count = data.getClipData().getItemCount();
                        results = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            results[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        results = new Uri[]{data.getData()};
                    }
                }
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            });

    private final ActivityResultLauncher<String[]> locationPermissionLauncher =
            registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), result -> {
                boolean granted = Boolean.TRUE.equals(result.get(Manifest.permission.ACCESS_FINE_LOCATION))
                        || Boolean.TRUE.equals(result.get(Manifest.permission.ACCESS_COARSE_LOCATION));
                if (pendingGeoCallback != null && pendingGeoOrigin != null) {
                    pendingGeoCallback.invoke(pendingGeoOrigin, granted, false);
                }
                pendingGeoCallback = null;
                pendingGeoOrigin = null;
            });

    private final ActivityResultLauncher<Intent> saveBackupLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                    Uri uri = result.getData().getData();
                    if (uri != null && pendingBackupContent != null) {
                        try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                            if (out != null) {
                                out.write(pendingBackupContent.getBytes(StandardCharsets.UTF_8));
                                out.flush();
                                Toast.makeText(this, "Backup saved successfully!", Toast.LENGTH_SHORT).show();
                            }
                        } catch (Exception e) {
                            Toast.makeText(this, "Could not save backup file", Toast.LENGTH_SHORT).show();
                        }
                    }
                }
                pendingBackupContent = null;
            });

    private final ActivityResultLauncher<Intent> saveImageLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                    Uri uri = result.getData().getData();
                    if (uri != null && pendingImageBytes != null) {
                        try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                            if (out != null) {
                                out.write(pendingImageBytes);
                                out.flush();
                                Toast.makeText(this, "Image saved successfully!", Toast.LENGTH_SHORT).show();
                            }
                        } catch (Exception e) {
                            Toast.makeText(this, "Could not save image file", Toast.LENGTH_SHORT).show();
                        }
                    }
                }
                pendingImageBytes = null;
            });

    private final ActivityResultLauncher<String[]> webPermissionLauncher =
            registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), result -> {
                PermissionRequest request = pendingWebPermissionRequest;
                pendingWebPermissionRequest = null;
                if (request == null) {
                    return;
                }
                ArrayList<String> grantedResources = new ArrayList<>();
                for (String res : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                        boolean camGranted = Boolean.TRUE.equals(result.get(Manifest.permission.CAMERA))
                                || ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                                == PackageManager.PERMISSION_GRANTED;
                        if (camGranted) {
                            grantedResources.add(res);
                        }
                    } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                        boolean micGranted = Boolean.TRUE.equals(result.get(Manifest.permission.RECORD_AUDIO))
                                || ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                                == PackageManager.PERMISSION_GRANTED;
                        if (micGranted) {
                            grantedResources.add(res);
                        }
                    }
                }
                if (!grantedResources.isEmpty()) {
                    request.grant(grantedResources.toArray(new String[0]));
                } else {
                    request.deny();
                }
            });

    private final ActivityResultLauncher<Intent> voiceInputLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                    ArrayList<String> matches =
                            result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                    if (matches != null && !matches.isEmpty() && matches.get(0) != null) {
                        String quoted = JSONObject.quote(matches.get(0));
                        webView.evaluateJavascript("window.onAndroidVoiceResult && window.onAndroidVoiceResult(" + quoted + ");", null);
                        return;
                    }
                }
                webView.evaluateJavascript("window.onAndroidVoiceError && window.onAndroidVoiceError('No voice input received');", null);
            });

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().setStatusBarColor(ContextCompat.getColor(this, R.color.navy_dark));
        getWindow().setNavigationBarColor(ContextCompat.getColor(this, R.color.navy_dark));
        WindowInsetsControllerCompat insetsController =
                new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
        insetsController.setAppearanceLightStatusBars(false);
        insetsController.setAppearanceLightNavigationBars(false);

        int navyDark = ContextCompat.getColor(this, R.color.navy_dark);
        FrameLayout rootContainer = new FrameLayout(this);
        rootContainer.setBackgroundColor(navyDark);
        rootContainer.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        webView = new WebView(this);
        webView.setBackgroundColor(navyDark);
        rootContainer.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        setContentView(rootContainer);

        ViewCompat.setOnApplyWindowInsetsListener(rootContainer, (view, windowInsets) -> {
            Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            int bottomInset = Math.max(bars.bottom, ime.bottom);
            view.setPadding(bars.left, bars.top, bars.right, bottomInset);
            return WindowInsetsCompat.CONSUMED;
        });

        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");
        // Battery Saver: TTS is lazily initialized on first speak() call instead of waking TTS service at app launch.

        webView.setWebViewClient(new WebViewClient() {
            @Nullable
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) {
                    return false;
                }
                String host = uri.getHost();
                if ("appassets.androidplatform.net".equalsIgnoreCase(host)) {
                    return false;
                }
                openExternalUri(uri);
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                injectAndroidBridgeHooks();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView webView,
                                             ValueCallback<Uri[]> filePathCallback,
                                             FileChooserParams fileChooserParams) {
                if (MainActivity.this.filePathCallback != null) {
                    MainActivity.this.filePathCallback.onReceiveValue(null);
                }
                MainActivity.this.filePathCallback = filePathCallback;

                Intent intent = fileChooserParams.createIntent();
                String[] acceptTypes = fileChooserParams.getAcceptTypes();
                if (acceptTypes != null && acceptTypes.length > 0) {
                    ArrayList<String> validMimes = new ArrayList<>();
                    for (String t : acceptTypes) {
                        if (t != null) {
                            for (String part : t.split(",")) {
                                String clean = part.trim();
                                if (clean.contains("/")) {
                                    validMimes.add(clean);
                                } else if (".pdf".equalsIgnoreCase(clean)) {
                                    validMimes.add("application/pdf");
                                }
                            }
                        }
                    }
                    if (validMimes.size() > 1) {
                        intent.setType("*/*");
                        intent.putExtra(Intent.EXTRA_MIME_TYPES, validMimes.toArray(new String[0]));
                    } else if (validMimes.size() == 1) {
                        intent.setType(validMimes.get(0));
                    }
                }
                try {
                    fileChooserLauncher.launch(intent);
                } catch (ActivityNotFoundException e) {
                    MainActivity.this.filePathCallback = null;
                    Toast.makeText(MainActivity.this, "No file picker found", Toast.LENGTH_SHORT).show();
                    return false;
                }
                return true;
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin,
                                                           GeolocationPermissions.Callback callback) {
                boolean hasFine = ContextCompat.checkSelfPermission(
                        MainActivity.this, Manifest.permission.ACCESS_FINE_LOCATION)
                        == PackageManager.PERMISSION_GRANTED;
                boolean hasCoarse = ContextCompat.checkSelfPermission(
                        MainActivity.this, Manifest.permission.ACCESS_COARSE_LOCATION)
                        == PackageManager.PERMISSION_GRANTED;

                if (hasFine || hasCoarse) {
                    callback.invoke(origin, true, false);
                } else {
                    pendingGeoOrigin = origin;
                    pendingGeoCallback = callback;
                    locationPermissionLauncher.launch(new String[]{
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                    });
                }
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    ArrayList<String> neededAndroidPerms = new ArrayList<>();
                    ArrayList<String> grantableResources = new ArrayList<>();

                    for (String res : request.getResources()) {
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                            grantableResources.add(res);
                            if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA)
                                    != PackageManager.PERMISSION_GRANTED) {
                                neededAndroidPerms.add(Manifest.permission.CAMERA);
                            }
                        } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                            grantableResources.add(res);
                            if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO)
                                    != PackageManager.PERMISSION_GRANTED) {
                                neededAndroidPerms.add(Manifest.permission.RECORD_AUDIO);
                            }
                        }
                    }

                    if (grantableResources.isEmpty()) {
                        request.deny();
                        return;
                    }

                    if (neededAndroidPerms.isEmpty()) {
                        request.grant(grantableResources.toArray(new String[0]));
                    } else {
                        if (pendingWebPermissionRequest != null) {
                            pendingWebPermissionRequest.deny();
                        }
                        pendingWebPermissionRequest = request;
                        webPermissionLauncher.launch(neededAndroidPerms.toArray(new String[0]));
                    }
                });
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingWebPermissionRequest == request) {
                    pendingWebPermissionRequest = null;
                }
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                WebView tempWebView = new WebView(MainActivity.this);
                tempWebView.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                        if (request.getUrl() != null) {
                            openExternalUri(request.getUrl());
                        }
                        v.destroy();
                        return true;
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(tempWebView);
                resultMsg.sendToTarget();
                return true;
            }
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                webView.evaluateJavascript(
                        "(function(){"
                                + "var g=document.getElementById('gemai-overlay');if(g && g.classList.contains('is-open')){closeGeminiOnlineView();return 'closed';}"
                                + "var f=document.getElementById('fsai-overlay');if(f && f.classList.contains('is-open')){closeFullScreenAiChat();return 'closed';}"
                                + "var m=document.getElementById('modal-backdrop');if(m && !m.classList.contains('hidden')){closeModal();return 'closed';}"
                                + "return 'none';})()",
                        val -> {
                            if ("\"closed\"".equals(val)) {
                                return;
                            }
                            if (webView.canGoBack()) {
                                webView.goBack();
                            } else {
                                long now = System.currentTimeMillis();
                                if (now - lastBackPressTime < 2000L) {
                                    finish();
                                } else {
                                    lastBackPressTime = now;
                                    Toast.makeText(MainActivity.this, "Press back again to exit", Toast.LENGTH_SHORT).show();
                                }
                            }
                        }
                );
            }
        });

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(APP_URL);
        }
    }

    private void injectAndroidBridgeHooks() {
        String js = "(function(){"
                + "if(!window.AndroidBridge) return;"
                + "window.print = function(){"
                + "  var title = (document.title || 'The_Power_Guys').replace(/[^a-zA-Z0-9 _-]/g, '');"
                + "  window.AndroidBridge.printDocument(title || 'The_Power_Guys');"
                + "};"
                + "if(typeof window.downloadBackupJSON === 'function'){"
                + "  window.downloadBackupJSON = function(){"
                + "    try{"
                + "      var dataStr = JSON.stringify(buildBackupObject(), null, 2);"
                + "      var fileName = 'the-power-guys-backup-' + todayISO() + '.json';"
                + "      window.AndroidBridge.saveJsonBackup(fileName, dataStr);"
                + "    }catch(e){"
                + "      if(typeof showToast==='function') showToast('Backup error','error');"
                + "    }"
                + "  };"
                + "}"
                + "})();";
        webView.evaluateJavascript(js, null);
    }

    private void openExternalUri(@NonNull Uri uri) {
        String scheme = uri.getScheme();
        Intent intent;
        if ("tel".equalsIgnoreCase(scheme)) {
            intent = new Intent(Intent.ACTION_DIAL, uri);
        } else if ("mailto".equalsIgnoreCase(scheme)) {
            intent = new Intent(Intent.ACTION_SENDTO, uri);
        } else {
            intent = new Intent(Intent.ACTION_VIEW, uri);
        }
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "No app available to open this link", Toast.LENGTH_SHORT).show();
        }
    }

    private void launchNativePrint(@NonNull String jobName) {
        PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
        if (printManager == null) {
            Toast.makeText(this, "Print service unavailable", Toast.LENGTH_SHORT).show();
            return;
        }
        PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(jobName);
        PrintAttributes attributes = new PrintAttributes.Builder()
                .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                .build();
        printManager.print(jobName, adapter, attributes);
    }

    private void launchBackupSaveDialog(@NonNull String fileName, @NonNull String content) {
        pendingBackupContent = content;
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, fileName);
        try {
            saveBackupLauncher.launch(intent);
        } catch (ActivityNotFoundException e) {
            pendingBackupContent = null;
            Toast.makeText(this, "No file manager available", Toast.LENGTH_SHORT).show();
        }
    }

    private void launchImageSaveDialog(@NonNull String fileName, @NonNull String base64DataUrl) {
        try {
            String pureBase64 = base64DataUrl.contains(",")
                    ? base64DataUrl.substring(base64DataUrl.indexOf(',') + 1)
                    : base64DataUrl;
            pendingImageBytes = Base64.decode(pureBase64, Base64.DEFAULT);
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("image/png");
            intent.putExtra(Intent.EXTRA_TITLE, fileName);
            saveImageLauncher.launch(intent);
        } catch (Exception e) {
            pendingImageBytes = null;
            Toast.makeText(this, "Could not export PNG image", Toast.LENGTH_SHORT).show();
        }
    }

    public class AndroidBridge {
        @JavascriptInterface
        public void printDocument(String jobName) {
            runOnUiThread(() -> launchNativePrint(
                    (jobName == null || jobName.trim().isEmpty()) ? "The Power Guys" : jobName.trim()
            ));
        }

        @JavascriptInterface
        public void saveJsonBackup(String fileName, String content) {
            runOnUiThread(() -> launchBackupSaveDialog(
                    (fileName == null || fileName.trim().isEmpty()) ? "the-power-guys-backup.json" : fileName.trim(),
                    content == null ? "{}" : content
            ));
        }

        @JavascriptInterface
        public void saveImageFile(String fileName, String base64DataUrl) {
            runOnUiThread(() -> launchImageSaveDialog(
                    (fileName == null || fileName.trim().isEmpty()) ? "the-power-guys-sld.png" : fileName.trim(),
                    base64DataUrl == null ? "" : base64DataUrl
            ));
        }

        @JavascriptInterface
        public void startVoiceInput(String langTag) {
            runOnUiThread(() -> {
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE,
                        (langTag == null || langTag.trim().isEmpty()) ? "en-IN" : langTag.trim());
                intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak item & qty (e.g. 2M box 4)");
                try {
                    voiceInputLauncher.launch(intent);
                } catch (ActivityNotFoundException e) {
                    webView.evaluateJavascript(
                            "window.onAndroidVoiceError && window.onAndroidVoiceError('Voice recognition service not installed on this device');",
                            null
                    );
                }
            });
        }

        @JavascriptInterface
        public void speak(String text, String langTag) {
            runOnUiThread(() -> speakWithNativeTts(text, langTag));
        }

        @JavascriptInterface
        public void stopSpeak() {
            runOnUiThread(() -> {
                if (textToSpeech != null) {
                    try {
                        textToSpeech.stop();
                    } catch (Exception ignored) {
                    }
                }
            });
        }
        @JavascriptInterface
        public String renderPdfBase64ToPng(String base64Pdf) {
            File tempFile = null;
            try {
                if (base64Pdf == null || base64Pdf.trim().isEmpty()) {
                    return "";
                }
                String pureBase64 = base64Pdf.contains(",")
                        ? base64Pdf.substring(base64Pdf.indexOf(',') + 1)
                        : base64Pdf;
                byte[] pdfBytes = Base64.decode(pureBase64, Base64.DEFAULT);
                tempFile = File.createTempFile("tpg_floorplan_", ".pdf", getCacheDir());
                try (FileOutputStream fos = new FileOutputStream(tempFile)) {
                    fos.write(pdfBytes);
                    fos.flush();
                }
                try (ParcelFileDescriptor pfd = ParcelFileDescriptor.open(tempFile, ParcelFileDescriptor.MODE_READ_ONLY);
                     PdfRenderer renderer = new PdfRenderer(pfd)) {
                    if (renderer.getPageCount() <= 0) {
                        return "";
                    }
                    try (PdfRenderer.Page page = renderer.openPage(0)) {
                        int pw = Math.max(1, page.getWidth());
                        int ph = Math.max(1, page.getHeight());
                        float scale = Math.min(2.0f, 1600f / Math.max(pw, ph));
                        int bmpW = Math.max(1, Math.round(pw * scale));
                        int bmpH = Math.max(1, Math.round(ph * scale));
                        Bitmap bmp = Bitmap.createBitmap(bmpW, bmpH, Bitmap.Config.ARGB_8888);
                        Canvas canvas = new Canvas(bmp);
                        canvas.drawColor(Color.WHITE);
                        page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                        ByteArrayOutputStream baos = new ByteArrayOutputStream();
                        bmp.compress(Bitmap.CompressFormat.PNG, 92, baos);
                        bmp.recycle();
                        return "data:image/png;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
                    }
                }
            } catch (Exception e) {
                return "";
            } finally {
                if (tempFile != null && tempFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tempFile.delete();
                }
            }
        }
    }

    private String pendingTtsText = null;
    private String pendingTtsLang = "hi-IN";

    private void initNativeTts() {
        if (textToSpeech != null) return;
        try {
            textToSpeech = new TextToSpeech(this, status -> {
                if (status == TextToSpeech.SUCCESS && textToSpeech != null) {
                    ttsReady = true;
                    configureTtsVoice(pendingTtsLang);
                    textToSpeech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override
                        public void onStart(String utteranceId) {
                        }

                        @Override
                        public void onDone(String utteranceId) {
                            if (utteranceId != null && !utteranceId.startsWith("tpg_tts_end_")) {
                                return;
                            }
                            runOnUiThread(() -> {
                                if (webView != null) {
                                    webView.evaluateJavascript("window.onAndroidTtsDone && window.onAndroidTtsDone();", null);
                                }
                            });
                        }

                        @Override
                        public void onError(String utteranceId) {
                            runOnUiThread(() -> {
                                if (webView != null) {
                                    webView.evaluateJavascript("window.onAndroidTtsDone && window.onAndroidTtsDone();", null);
                                }
                            });
                        }
                    });
                    if (pendingTtsText != null && !pendingTtsText.trim().isEmpty()) {
                        String toSpeak = pendingTtsText;
                        String lang = pendingTtsLang;
                        pendingTtsText = null;
                        speakWithNativeTts(toSpeak, lang);
                    }
                }
            });
        } catch (Exception ignored) {
            ttsReady = false;
        }
    }

    private void configureTtsVoice(String langTag) {
        if (textToSpeech == null || !ttsReady) return;
        try {
            boolean wantHi = langTag == null || langTag.toLowerCase(Locale.ROOT).startsWith("hi");
            Locale target = wantHi ? new Locale("hi", "IN") : new Locale("en", "IN");
            textToSpeech.setLanguage(target);
            // Soft, warm, gentle natural female tuning (never robotic or sharp)
            textToSpeech.setPitch(1.08f);
            textToSpeech.setSpeechRate(0.93f);
            Set<Voice> voices = textToSpeech.getVoices();
            if (voices != null) {
                Voice best = null;
                int bestScore = Integer.MIN_VALUE;
                for (Voice v : voices) {
                    if (v == null || v.getLocale() == null) continue;
                    String vLang = v.getLocale().getLanguage();
                    if (!vLang.equalsIgnoreCase(target.getLanguage())) continue;
                    String name = v.getName() != null ? v.getName().toLowerCase(Locale.ROOT) : "";
                    if (name.contains("hid") || name.contains("hie") || name.contains("hif")
                            || name.contains("male") || name.contains("madhur")
                            || name.contains("prabhat") || name.contains("espeak")) {
                        continue;
                    }
                    int score = 0;
                    if ("IN".equalsIgnoreCase(v.getLocale().getCountry())) score += 25;
                    if (name.contains("hia") || name.contains("hic") || name.contains("swara")
                            || name.contains("neerja") || name.contains("lekha") || name.contains("aditi")
                            || name.contains("female")) {
                        score += 60;
                    }
                    if (name.contains("network") || name.contains("wavenet") || name.contains("neural") || name.contains("natural")) {
                        score += 20;
                    }
                    if (!v.isNetworkConnectionRequired()) score += 15;
                    int q = v.getQuality();
                    if (q >= Voice.QUALITY_VERY_HIGH) score += 35;
                    else if (q >= Voice.QUALITY_HIGH) score += 25;
                    else if (q >= Voice.QUALITY_NORMAL) score += 10;
                    if (score > bestScore) {
                        bestScore = score;
                        best = v;
                    }
                }
                if (best != null) {
                    textToSpeech.setVoice(best);
                }
            }
        } catch (Exception ignored) {
        }
    }

    private void speakWithNativeTts(String text, String langTag) {
        if (text == null || text.trim().isEmpty()) {
            if (webView != null) {
                webView.evaluateJavascript("window.onAndroidTtsDone && window.onAndroidTtsDone();", null);
            }
            return;
        }
        if (textToSpeech == null) {
            pendingTtsText = text.trim();
            pendingTtsLang = (langTag == null || langTag.trim().isEmpty()) ? "hi-IN" : langTag.trim();
            initNativeTts();
            return;
        }
        if (!ttsReady) {
            pendingTtsText = text.trim();
            pendingTtsLang = (langTag == null || langTag.trim().isEmpty()) ? "hi-IN" : langTag.trim();
            return;
        }
        configureTtsVoice(langTag);
        try {
            String cleaned = text.trim();
            String[] rawParts = cleaned.split("(?<=[।.!?\\n])\\s+|(?<=,)\\s+");
            ArrayList<String> chunks = new ArrayList<>();
            StringBuilder buf = new StringBuilder();
            for (String p : rawParts) {
                String s = p.trim();
                if (s.isEmpty()) continue;
                if (buf.length() > 0 && buf.length() + s.length() > 110) {
                    chunks.add(buf.toString().trim());
                    buf.setLength(0);
                }
                if (buf.length() > 0) buf.append(" ");
                buf.append(s);
                if (s.endsWith("।") || s.endsWith(".") || s.endsWith("!") || s.endsWith("?") || buf.length() >= 75) {
                    chunks.add(buf.toString().trim());
                    buf.setLength(0);
                }
            }
            if (buf.length() > 0) chunks.add(buf.toString().trim());
            if (chunks.isEmpty()) chunks.add(cleaned);

            long baseId = System.currentTimeMillis();
            for (int i = 0; i < chunks.size(); i++) {
                String chunk = chunks.get(i);
                int queueMode = (i == 0) ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD;
                String uttId = (i == chunks.size() - 1) ? ("tpg_tts_end_" + baseId) : ("tpg_tts_" + baseId + "_" + i);
                textToSpeech.speak(chunk, queueMode, null, uttId);
                if (i < chunks.size() - 1) {
                    long pauseMs = (chunk.endsWith("।") || chunk.endsWith(".") || chunk.endsWith("!") || chunk.endsWith("?")) ? 220L : 110L;
                    textToSpeech.playSilentUtterance(pauseMs, TextToSpeech.QUEUE_ADD, "tpg_pause_" + baseId + "_" + i);
                }
            }
        } catch (Exception ignored) {
            if (webView != null) {
                webView.evaluateJavascript("window.onAndroidTtsDone && window.onAndroidTtsDone();", null);
            }
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.resumeTimers();
            webView.onResume();
            webView.evaluateJavascript("window.onAppForeground && window.onAppForeground();", null);
        }
    }

    @Override
    protected void onPause() {
        if (textToSpeech != null) {
            try {
                textToSpeech.stop();
            } catch (Exception ignored) {
            }
        }
        if (webView != null) {
            webView.evaluateJavascript("window.onAppBackground && window.onAppBackground();", null);
            webView.onPause();
            webView.pauseTimers();
        }
        super.onPause();
    }

    @Override
    protected void onStop() {
        if (textToSpeech != null) {
            try {
                textToSpeech.stop();
            } catch (Exception ignored) {
            }
        }
        super.onStop();
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (webView != null && level >= TRIM_MEMORY_UI_HIDDEN) {
            try {
                webView.clearCache(false);
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onDestroy() {
        if (textToSpeech != null) {
            try {
                textToSpeech.stop();
                textToSpeech.shutdown();
            } catch (Exception ignored) {
            }
            textToSpeech = null;
        }
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
