package com.dafeiyu.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    private static final String TAG = "DaFeiYu";
    private static final int REQ_PICK = 1001;
    private static final int REQ_EXPORT = 1002;
    private static WeakReference<MainActivity> current = new WeakReference<>(null);

    private FrameLayout root;
    private WebView webView;
    private SecureStore secureStore;
    private ApiClient apiClient;
    private UpdateManager updateManager;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newCachedThreadPool();
    private String pendingExportContent;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        current = new WeakReference<>(this);
        secureStore = new SecureStore(this);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                v.setPadding(i.left, i.top, i.right, i.bottom);
            } else {
                v.setPadding(0, insets.getSystemWindowInsetTop(), 0, Math.max(0, insets.getSystemWindowInsetBottom()));
            }
            return insets.consumeSystemWindowInsets();
        });

        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setLoadWithOverviewMode(false);
        s.setUseWideViewPort(false);
        try { s.setSafeBrowsingEnabled(false); } catch (Exception ignored) {}
        webView.setBackgroundColor(Color.BLACK);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (u != null && "https".equals(u.getScheme()) && "appassets.local".equals(u.getHost())) {
                    String path = u.getPath();
                    if (path != null && path.startsWith("/img/")) {
                        WebResourceResponse r = ImageStore.serve(MainActivity.this, path.substring(5));
                        if (r != null) return r;
                    }
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null,
                            new ByteArrayInputStream(new byte[0]));
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (u != null && "https".equals(u.getScheme()) && "appassets.local".equals(u.getHost())) return false;
                if (u != null) openUrl(u.toString());
                return true;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(android.webkit.ConsoleMessage msg) {
                Log.d(TAG, "JS " + msg.message() + " @" + msg.lineNumber());
                return true;
            }
        });

        apiClient = new ApiClient(this, webView, secureStore);
        updateManager = new UpdateManager(this, webView);
        webView.addJavascriptInterface(new Bridge(this, secureStore, apiClient, updateManager), "NF");
        root.addView(webView);
        setContentView(root);
        // Must run after setContentView(): on Android 17 the Window has no DecorView
        // (and getInsetsController() throws) until a content view has been installed.
        setupWindow();
        webView.loadUrl("file:///android_asset/index.html");
    }

    private void setupWindow() {
        try {
            getWindow().setStatusBarColor(Color.TRANSPARENT);
            getWindow().setNavigationBarColor(Color.TRANSPARENT);
        } catch (Exception ignored) {}
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                getWindow().setDecorFitsSystemWindows(false);
                applyIconAppearance(false);
            } else {
                View decor = getWindow().getDecorView();
                if (decor != null) {
                    decor.setSystemUiVisibility(
                            View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
                }
            }
        } catch (Exception ignored) {}
    }

    private void applyIconAppearance(boolean light) {
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                View decor = getWindow().getDecorView();
                WindowInsetsController c = decor != null ? decor.getWindowInsetsController() : null;
                if (c != null) {
                    int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                            | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                    c.setSystemBarsAppearance(light ? mask : 0, mask);
                }
            } else {
                View dv = getWindow().getDecorView();
                if (dv != null) {
                    int vis = dv.getSystemUiVisibility();
                    if (light) vis |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    else vis &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    dv.setSystemUiVisibility(vis);
                }
            }
        } catch (Exception ignored) {}
    }

    void js(final String script) {
        main.post(() -> {
            WebView w = webView;
            if (w != null) {
                try { w.evaluateJavascript(script, null); } catch (Exception ignored) {}
            }
        });
    }

    void toast(final String text) {
        runOnUiThread(() -> {
            try { Toast.makeText(this, text, Toast.LENGTH_SHORT).show(); } catch (Exception ignored) {}
        });
    }

    String getSystemTheme() {
        int mode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return mode == Configuration.UI_MODE_NIGHT_YES ? "dark" : "light";
    }

    void setChrome(final String bgHex, final boolean light) {
        runOnUiThread(() -> {
            int color;
            try { color = Color.parseColor(bgHex); }
            catch (Exception e) { color = light ? 0xFFF5F7FB : 0xFF000000; }
            if (root != null) root.setBackgroundColor(color);
            if (webView != null) webView.setBackgroundColor(color);
            applyIconAppearance(light);
        });
    }

    void copyText(String text) {
        runOnUiThread(() -> {
            try {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("大肥鱼", text == null ? "" : text));
            } catch (Exception ignored) {}
        });
    }

    void openUrl(String url) {
        if (url == null) return;
        if (!(url.startsWith("https://") || url.startsWith("http://"))) return;
        runOnUiThread(() -> {
            try {
                Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
            } catch (Exception e) {
                toast("无法打开链接");
            }
        });
    }

    void pickImage() {
        runOnUiThread(() -> {
            try {
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.setType("image/*");
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, false);
                startActivityForResult(Intent.createChooser(i, "选择图片"), REQ_PICK);
            } catch (Exception e) {
                js("window.__onImagePicked&&window.__onImagePicked(" + errObj("无法打开图片选择器") + ")");
            }
        });
    }

    void saveImage(final String base64, final String filename) {
        io.execute(() -> {
            try {
                ImageStore.savePng(this, base64, filename);
                js("window.__onImageSaved&&window.__onImageSaved(true," + JSONObject.quote("已保存到相册（Pictures/大肥鱼）") + ")");
            } catch (Exception e) {
                String msg = e.getMessage() == null ? "未知错误" : e.getMessage();
                js("window.__onImageSaved&&window.__onImageSaved(false," + JSONObject.quote("保存失败：" + msg) + ")");
            }
        });
    }

    boolean clearImages() {
        return ImageStore.clear(this);
    }

    void exportTextFile(final String filename, final String content) {
        runOnUiThread(() -> {
            try {
                pendingExportContent = content;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("application/json");
                i.putExtra(Intent.EXTRA_TITLE, filename == null ? "dafeiyu-export.json" : filename);
                startActivityForResult(i, REQ_EXPORT);
            } catch (Exception e) {
                pendingExportContent = null;
                js("window.__onExported&&window.__onExported(false," + JSONObject.quote("无法打开保存位置") + ")");
            }
        });
    }

    void openInstallPermissionSettings() {
        runOnUiThread(() -> {
            try {
                Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName()));
                startActivity(i);
            } catch (Exception e) {
                try {
                    startActivity(new Intent(Settings.ACTION_SECURITY_SETTINGS));
                } catch (Exception ignored) {
                    toast("请到系统设置中允许本应用安装未知应用");
                }
            }
        });
    }

    private static String errObj(String message) {
        try {
            JSONObject o = new JSONObject();
            o.put("ok", false);
            o.put("error", message == null ? "" : message);
            return o.toString();
        } catch (Exception e) {
            return "{\"ok\":false,\"error\":\"\"}";
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_PICK) {
            final Uri uri = (resultCode == RESULT_OK && data != null) ? data.getData() : null;
            if (uri == null) {
                js("window.__onImagePicked&&window.__onImagePicked(" + errObj("已取消选择") + ")");
                return;
            }
            io.execute(() -> {
                try {
                    JSONObject o = ImageStore.importImage(this, uri);
                    o.put("ok", true);
                    js("window.__onImagePicked&&window.__onImagePicked(" + o + ")");
                } catch (Exception e) {
                    Log.w(TAG, "import image failed", e);
                    String msg = e.getMessage() == null ? "图片处理失败" : e.getMessage();
                    js("window.__onImagePicked&&window.__onImagePicked(" + errObj(msg) + ")");
                }
            });
        } else if (requestCode == REQ_EXPORT) {
            final Uri uri = (resultCode == RESULT_OK && data != null) ? data.getData() : null;
            final String content = pendingExportContent;
            pendingExportContent = null;
            if (uri == null || content == null) {
                js("window.__onExported&&window.__onExported(false," + JSONObject.quote("已取消导出") + ")");
                return;
            }
            io.execute(() -> {
                boolean ok = false;
                String msg;
                try (OutputStream os = getContentResolver().openOutputStream(uri, "wt")) {
                    if (os == null) throw new Exception("无法写入文件");
                    os.write(content.getBytes(StandardCharsets.UTF_8));
                    os.flush();
                    ok = true;
                    msg = "已导出对话记录";
                } catch (Exception e) {
                    msg = "导出失败：" + (e.getMessage() == null ? "未知错误" : e.getMessage());
                }
                js("window.__onExported&&window.__onExported(" + ok + "," + JSONObject.quote(msg) + ")");
            });
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        js("window.__onSystemTheme&&window.__onSystemTheme()");
    }

    @Override
    public void onBackPressed() {
        WebView w = webView;
        if (w == null) {
            super.onBackPressed();
            return;
        }
        w.evaluateJavascript("(window.__handleBack&&window.__handleBack())===true", value -> {
            if (!"true".equals(value)) {
                WebView ww = webView;
                if (ww != null && ww.canGoBack()) ww.goBack();
                else MainActivity.super.onBackPressed();
            }
        });
    }

    static void onInstallResult(int status, String message) {
        final MainActivity a = current.get();
        if (a == null) return;
        JSONObject o = new JSONObject();
        try {
            o.put("ok", status == PackageInstaller.STATUS_SUCCESS);
            o.put("pending", status == PackageInstaller.STATUS_PENDING_USER_ACTION);
            o.put("status", status);
            o.put("message", message == null ? "" : message);
        } catch (Exception ignored) {}
        a.js("window.__onUpdateInstallResult&&window.__onUpdateInstallResult(" + o.toString() + ")");
    }

    @Override
    protected void onDestroy() {
        current = new WeakReference<>(null);
        if (apiClient != null) apiClient.shutdown();
        if (updateManager != null) updateManager.shutdown();
        io.shutdownNow();
        if (webView != null) {
            try {
                webView.removeJavascriptInterface("NF");
                webView.loadUrl("about:blank");
                webView.destroy();
            } catch (Exception ignored) {}
            webView = null;
        }
        super.onDestroy();
    }
}
