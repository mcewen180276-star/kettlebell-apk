package com.mcewen.kettlebellstudio;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.ClipboardManager;
import android.content.ClipData;
import android.content.res.Configuration;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.speech.tts.TextToSpeech;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Arrays;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/assets/index.html";
    private static final Set<String> ASSETS = new HashSet<>(Arrays.asList("index.html", "style.css", "app.js", "data.js", "combos.js", "ai.js", "icon.png"));
    private static final int PICK_FILE = 1001;
    private static final int SAVE_FILE = 1002;
    private static final int IMPORT_BACKUP = 1003;
    private WebView web;
    private AiClient aiClient;
    private FrameLayout root;
    private ValueCallback<Uri[]> fileCallback;
    private byte[] pendingExport;
    private TextToSpeech tts;
    private boolean voiceReady = false;
    private String pendingSpeech;
    private ToneGenerator tone;
    private boolean classMode = false;
    private boolean fullscreen = false;
    private boolean pageReady = false;

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.rgb(23,39,35));
        getWindow().setNavigationBarColor(Color.rgb(23,39,35));
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(23,39,35));
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(241,243,239));
        root.addView(web, new FrameLayout.LayoutParams(-1,-1));
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                android.graphics.Insets ime = insets.getInsets(WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
                return insets;
            });
            root.requestApplyInsets();
        }

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setBlockNetworkLoads(true);
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                if (!"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost()) ||
                        path == null || !path.startsWith("/assets/")) return denied();
                String asset = path.substring("/assets/".length());
                if (!ASSETS.contains(asset)) return denied();
                try {
                    String mime = asset.endsWith(".js") ? "application/javascript" :
                            asset.endsWith(".css") ? "text/css" :
                            asset.endsWith(".png") ? "image/png" : "text/html";
                    InputStream stream = getAssets().open(asset);
                    Map<String,String> headers = new HashMap<>();
                    headers.put("Cache-Control", "no-store");
                    headers.put("X-Content-Type-Options", "nosniff");
                    return new WebResourceResponse(mime, asset.endsWith(".png") ? null : "UTF-8", 200, "OK", headers, stream);
                } catch (Exception ex) { return denied(); }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) &&
                        "/assets/index.html".equals(uri.getPath())) return false;
                if (request.isForMainFrame() && ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))) {
                    openExternal(uri);
                }
                return true;
            }
            @Override public void onPageFinished(WebView view, String url) { pageReady = HOME.equals(url.split("#",2)[0]); }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this).setMessage(message)
                    .setPositiveButton(android.R.string.ok, (d,w) -> result.confirm())
                    .setOnCancelListener(d -> result.cancel()).show();
                return true;
            }
            @Override public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this).setMessage(message)
                    .setPositiveButton(android.R.string.ok, (d,w) -> result.confirm())
                    .setNegativeButton(android.R.string.cancel, (d,w) -> result.cancel())
                    .setOnCancelListener(d -> result.cancel()).show();
                return true;
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                // Some document providers label JSON backups as plain text or binary.
                intent.setType("*/*");
                try { startActivityForResult(intent, PICK_FILE); }
                catch (ActivityNotFoundException e) { fileCallback.onReceiveValue(null); fileCallback = null; message("No file picker available."); }
                return true;
            }
        });
        try {
            tone = new ToneGenerator(AudioManager.STREAM_MUSIC, 70);
        } catch (Exception ignored) {}
        tts = new TextToSpeech(this, status -> runOnUiThread(() -> {
            if (status == TextToSpeech.SUCCESS && tts != null) {
                int lang = tts.setLanguage(Locale.UK);
                if (lang == TextToSpeech.LANG_MISSING_DATA || lang == TextToSpeech.LANG_NOT_SUPPORTED)
                    tts.setLanguage(Locale.getDefault());
                tts.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
                tts.setSpeechRate(.97f);
                voiceReady = true;
                if (pendingSpeech != null) { speak(pendingSpeech); pendingSpeech = null; }
            } else { pendingSpeech = null; }
        }));
        aiClient = new AiClient(this, (id,ok,payload) -> runOnUiThread(() -> eval("window.aiNativeResult && window.aiNativeResult(" + JSONObject.quote(id) + "," + ok + "," + JSONObject.quote(payload) + ")")));
        web.loadUrl(HOME);
    }

    private WebResourceResponse denied() {
        return new WebResourceResponse("text/plain","UTF-8",403,"Forbidden",
                new HashMap<>(),new ByteArrayInputStream(new byte[0]));
    }
    private void openExternal(Uri uri) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
        catch (ActivityNotFoundException e) { message("No browser available for this link."); }
    }
    private void message(String text) { Toast.makeText(this, text, Toast.LENGTH_SHORT).show(); }
    private void eval(String script) { if (web != null && pageReady) web.evaluateJavascript(script, null); }
    private void speak(String text) {
        if (text == null || text.isEmpty()) return;
        if (text.length() > 300) text = text.substring(0,300);
        if (!voiceReady) { pendingSpeech = text; return; }
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "cue-" + System.nanoTime());
    }
    private void stopSpeech() { pendingSpeech = null; if (tts != null) tts.stop(); }

    private void applyFullscreen(boolean enable) {
        fullscreen = enable;
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController ctrl = getWindow().getInsetsController();
            if (ctrl != null) {
                ctrl.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                if (enable) ctrl.hide(WindowInsets.Type.systemBars());
                else ctrl.show(WindowInsets.Type.systemBars());
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(enable
                ? View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                : View.SYSTEM_UI_FLAG_VISIBLE);
        }
        if (root != null) root.requestApplyInsets();
    }

    public final class Bridge {
        @JavascriptInterface public String aiConfig() { return aiClient.config(); }
        @JavascriptInterface public String saveAiConfig(String provider,String model,String key) { return aiClient.save(provider,model,key); }
        @JavascriptInterface public void clearAiConfig() { aiClient.clear(); }
        @JavascriptInterface public void requestAi(String id,String prompt) { aiClient.request(id,prompt); }
        @JavascriptInterface public void cancelAi(String id) { aiClient.cancel(id); }
        @JavascriptInterface public void openAiKeyPage(String provider) { runOnUiThread(() -> openExternal(Uri.parse("openai".equals(provider) ? "https://platform.openai.com/api-keys" : "https://aistudio.google.com/api-keys"))); }
        @JavascriptInterface public void copyText(String text) {
            runOnUiThread(() -> {
                ClipboardManager manager=(ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
                if(manager!=null && text!=null && text.length()<=130000) manager.setPrimaryClip(ClipData.newPlainText("Kettlebell AI prompt",text));
            });
        }
        @JavascriptInterface public void speakCue(String cue) { runOnUiThread(() -> speak(cue)); }
        @JavascriptInterface public void stopCue() { runOnUiThread(MainActivity.this::stopSpeech); }
        @JavascriptInterface public void beep(int frequency) {
            runOnUiThread(() -> { if (tone != null) tone.startTone(frequency < 700 ? ToneGenerator.TONE_PROP_ACK : ToneGenerator.TONE_PROP_BEEP, 180); });
        }
        @JavascriptInterface public void setClassMode(boolean enabled) {
            runOnUiThread(() -> {
                classMode = enabled;
                if (enabled) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else { getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); stopSpeech(); applyFullscreen(false); }
            });
        }
        @JavascriptInterface public void toggleFullscreen() { runOnUiThread(() -> applyFullscreen(!fullscreen)); }
        @JavascriptInterface public void exitToHome() { runOnUiThread(() -> moveTaskToBack(true)); }
        @JavascriptInterface public void importBackup() {
            runOnUiThread(() -> {
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                try { startActivityForResult(intent, IMPORT_BACKUP); }
                catch (ActivityNotFoundException e) { message("No file picker available."); }
            });
        }
        @JavascriptInterface public void printPlan() {
            runOnUiThread(() -> {
                PrintManager manager = (PrintManager) getSystemService(PRINT_SERVICE);
                if (manager == null) { message("Printing is unavailable."); return; }
                manager.print("Kettlebell Studio class plan", web.createPrintDocumentAdapter("Kettlebell class"), new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
            });
        }
        @JavascriptInterface public void saveFile(String filename, String contents, String mimeType) {
            runOnUiThread(() -> {
                if (pendingExport != null) { message("Finish the previous save first."); return; }
                if (contents == null || contents.length() > 20_000_000) { message("Export is too large."); return; }
                pendingExport = contents.getBytes(StandardCharsets.UTF_8);
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("application/json".equals(mimeType) ? "application/json" : "text/html");
                intent.putExtra(Intent.EXTRA_TITLE, filename.replaceAll("[/\\\\]", "_"));
                try { startActivityForResult(intent, SAVE_FILE); }
                catch (ActivityNotFoundException e) { pendingExport = null; message("No file save provider available."); }
            });
        }
        @JavascriptInterface public void openVideo(String url) {
            runOnUiThread(() -> {
                Uri uri = Uri.parse(url);
                if ("https".equals(uri.getScheme()) && "www.youtube.com".equals(uri.getHost())) openExternal(uri);
            });
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == PICK_FILE) {
            ValueCallback<Uri[]> callback = fileCallback;
            fileCallback = null;
            if (callback != null)
                callback.onReceiveValue(resultCode == RESULT_OK && data != null && data.getData() != null
                        ? new Uri[] { data.getData() } : null);
        } else if (requestCode == IMPORT_BACKUP) {
            if (resultCode != RESULT_OK || data == null || data.getData() == null) return;
            Uri source = data.getData();
            new Thread(() -> {
                try (InputStream in = getContentResolver().openInputStream(source);
                     ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                    if (in == null) throw new java.io.IOException("Cannot open selected file");
                    byte[] buffer = new byte[8192];
                    int n;
                    while ((n = in.read(buffer)) != -1) {
                        bytes.write(buffer, 0, n);
                        if (bytes.size() > 8_000_000) throw new java.io.IOException("Backup too large");
                    }
                    String json = new String(bytes.toByteArray(), StandardCharsets.UTF_8);
                    runOnUiThread(() -> eval("window.nativeImportBackup && window.nativeImportBackup(" + JSONObject.quote(json) + ")"));
                } catch (Exception e) { runOnUiThread(() -> message("Could not read backup file.")); }
            }).start();
        } else if (requestCode == SAVE_FILE) {
            byte[] bytes = pendingExport; pendingExport = null;
            if (resultCode != RESULT_OK || data == null || data.getData() == null || bytes == null) return;
            Uri dest = data.getData();
            new Thread(() -> {
                try (OutputStream out = getContentResolver().openOutputStream(dest,"wt")) {
                    if (out == null) throw new java.io.IOException("Cannot open selected file");
                    out.write(bytes);
                    runOnUiThread(() -> message("File saved."));
                } catch (Exception e) { runOnUiThread(() -> message("File could not be saved.")); }
            }).start();
        }
    }
    @Override public void onConfigurationChanged(Configuration config) { super.onConfigurationChanged(config); if (root != null) root.requestApplyInsets(); }
    @Override public void onBackPressed() { if (pageReady) eval("window.nativeBack && window.nativeBack()"); else moveTaskToBack(true); }
    @Override protected void onPause() {
        if (classMode) eval("window.nativePause && window.nativePause()");
        stopSpeech();
        super.onPause();
    }
    @Override protected void onDestroy() {
        stopSpeech();
        if (aiClient != null) aiClient.cancelAll();
        if (tts != null) { tts.shutdown(); tts = null; }
        if (tone != null) { tone.release(); tone = null; }
        if (fileCallback != null) { fileCallback.onReceiveValue(null); fileCallback = null; }
        if (web != null) { web.removeJavascriptInterface("AndroidBridge"); root.removeView(web); web.destroy(); web=null; }
        super.onDestroy();
    }
}
