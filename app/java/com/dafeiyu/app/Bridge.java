package com.dafeiyu.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;

import java.io.File;

/**
 * The JavaScript <-> Android bridge. Every method here is callable from the
 * local WebView UI only (the WebView never loads remote pages).
 */
public class Bridge {
    private final MainActivity act;
    private final SecureStore secure;
    private final ApiClient api;
    private final UpdateManager updates;
    private final Context ctx;

    Bridge(MainActivity act, SecureStore secure, ApiClient api, UpdateManager updates) {
        this.act = act;
        this.secure = secure;
        this.api = api;
        this.updates = updates;
        this.ctx = act.getApplicationContext();
    }

    private SharedPreferences prefs() {
        return ctx.getSharedPreferences("dafeiyu", Context.MODE_PRIVATE);
    }

    @JavascriptInterface
    public String getAppInfo() {
        try {
            PackageInfo pi = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            long code = Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
            JSONObject o = new JSONObject();
            o.put("versionName", pi.versionName == null ? "1.0.0" : pi.versionName);
            o.put("versionCode", code);
            o.put("packageName", ctx.getPackageName());
            return o.toString();
        } catch (Exception e) {
            return "{\"versionName\":\"1.0.0\",\"versionCode\":1,\"packageName\":\"com.dafeiyu.app\"}";
        }
    }

    @JavascriptInterface
    public String loadSettings() {
        return prefs().getString("settings", "{}");
    }

    @JavascriptInterface
    public void saveSettings(String json) {
        prefs().edit().putString("settings", json == null ? "{}" : json).apply();
    }

    @JavascriptInterface
    public String getConversations() {
        return Util.readFile(new File(ctx.getFilesDir(), "conversations.json"), "[]");
    }

    @JavascriptInterface
    public void saveConversations(String json) {
        try {
            Util.writeAtomic(new File(ctx.getFilesDir(), "conversations.json"), json == null ? "[]" : json);
        } catch (Exception ignored) {}
    }

    @JavascriptInterface
    public String getKeyInfo() {
        JSONObject o = new JSONObject();
        try {
            String key = secure.getApiKey();
            o.put("hasKey", key != null && !key.trim().isEmpty());
            o.put("mask", key == null ? "" : SecureStore.mask(key));
        } catch (Exception e) {
            try {
                o.put("hasKey", false);
                o.put("mask", "");
            } catch (Exception ignored) {}
        }
        return o.toString();
    }

    @JavascriptInterface
    public String setApiKey(String key) {
        JSONObject o = new JSONObject();
        try {
            String k = key == null ? "" : key.trim();
            if (k.isEmpty()) throw new Exception("API Key 不能为空");
            if (k.length() > 300) throw new Exception("API Key 过长");
            secure.saveApiKey(k);
            o.put("ok", true);
            o.put("mask", SecureStore.mask(k));
        } catch (Exception e) {
            try {
                o.put("ok", false);
                o.put("error", "保存失败：" + (e.getMessage() == null ? "未知错误" : e.getMessage()));
            } catch (Exception ignored) {}
        }
        return o.toString();
    }

    @JavascriptInterface
    public void clearApiKey() {
        secure.clear();
    }

    @JavascriptInterface
    public void testConnection() {
        api.testConnection();
    }

    @JavascriptInterface
    public void fetchBalance() {
        api.fetchBalance();
    }

    @JavascriptInterface
    public String getSystemTheme() {
        return act.getSystemTheme();
    }

    @JavascriptInterface
    public void sendMessage(String reqId, String payload) {
        api.send(reqId, payload);
    }

    @JavascriptInterface
    public void abort(String reqId) {
        api.abort(reqId);
    }

    @JavascriptInterface
    public void pickImage() {
        act.pickImage();
    }

    @JavascriptInterface
    public void saveImage(String base64, String filename) {
        act.saveImage(base64, filename);
    }

    @JavascriptInterface
    public void copyText(String text) {
        act.copyText(text);
    }

    @JavascriptInterface
    public void openUrl(String url) {
        act.openUrl(url);
    }

    @JavascriptInterface
    public void setChrome(String bg, boolean light) {
        act.setChrome(bg, light);
    }

    @JavascriptInterface
    public void exportText(String filename, String content) {
        act.exportTextFile(filename, content);
    }

    @JavascriptInterface
    public boolean clearImages() {
        return act.clearImages();
    }

    @JavascriptInterface
    public void checkUpdate(String url) {
        updates.check(url);
    }

    @JavascriptInterface
    public void downloadUpdate(String url, String sha256, String reqId) {
        updates.download(url, sha256, reqId);
    }

    @JavascriptInterface
    public void cancelUpdate(String reqId) {
        updates.cancel(reqId);
    }

    @JavascriptInterface
    public void installUpdate() {
        updates.install();
    }

    @JavascriptInterface
    public void openInstallPermissionSettings() {
        act.openInstallPermissionSettings();
    }

    @JavascriptInterface
    public String canInstallPackages() {
        try {
            return String.valueOf(ctx.getPackageManager().canRequestPackageInstalls());
        } catch (Exception e) {
            return "false";
        }
    }
}
