package com.dafeiyu.app;

import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * In-app updater: reads a static update.json, downloads the APK over HTTPS,
 * verifies SHA-256 + package name + version + signing certificate, then hands
 * it to the system PackageInstaller after user confirmation.
 */
class UpdateManager {
    private final MainActivity act;
    private final WebView webView;
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private volatile HttpURLConnection downloadConn;
    private volatile String currentReqId;
    private volatile boolean cancelRequested;
    private volatile boolean downloading;
    private volatile File pendingApk;
    private volatile String pendingSha;
    private volatile boolean closed;

    UpdateManager(MainActivity act, WebView webView) {
        this.act = act;
        this.webView = webView;
    }

    private void emit(String fn, String json) {
        if (closed) return;
        final String js = "window." + fn + "&&window." + fn + "(" + json + ");";
        webView.post(() -> {
            if (!closed) {
                try { webView.evaluateJavascript(js, null); } catch (Exception ignored) {}
            }
        });
    }

    void check(final String url) {
        pool.execute(() -> {
            JSONObject res = new JSONObject();
            try {
                if (url == null || !url.startsWith("https://")) throw new Exception("更新源必须是 HTTPS 地址");
                JSONObject manifest = fetchJson(url);
                res.put("ok", true);
                res.put("manifest", manifest);
            } catch (Exception e) {
                try {
                    res.put("ok", false);
                    res.put("error", friendly(e));
                } catch (Exception ignored) {}
            }
            emit("__onUpdateChecked", res.toString());
        });
    }

    private JSONObject fetchJson(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        c.setInstanceFollowRedirects(true);
        c.setRequestProperty("Accept", "application/json");
        c.setRequestProperty("User-Agent", "DaFeiYu-Android/1.0");
        try {
            int code = c.getResponseCode();
            if (code != 200) throw new Exception("更新清单请求失败（HTTP " + code + "）");
            String body = Util.readAll(c.getInputStream());
            if (body.length() > 200000) throw new Exception("更新清单过大");
            JSONObject o = new JSONObject(body);
            if (o.optLong("versionCode", -1) <= 0) throw new Exception("更新清单缺少 versionCode");
            String apkUrl = o.optString("apkUrl", "");
            if (!apkUrl.startsWith("https://")) throw new Exception("更新清单中的 apkUrl 必须是 HTTPS 地址");
            String sha = o.optString("sha256", "");
            if (!sha.matches("(?i)[0-9a-f]{64}")) throw new Exception("更新清单缺少有效的 sha256");
            return o;
        } finally {
            c.disconnect();
        }
    }

    private static String friendly(Throwable e) {
        String name = e.getClass().getSimpleName();
        if (name.contains("UnknownHost")) return "无法连接更新服务器（域名解析失败，请检查网络或稍后再试）";
        if (name.contains("Timeout")) return "连接更新服务器超时";
        String m = e.getMessage();
        return (m == null || m.isEmpty()) ? "更新失败" : m;
    }

    void download(final String url, final String sha, final String reqId) {
        if (downloading) {
            emitDownloaded(reqId, false, "已有更新正在下载", false);
            return;
        }
        downloading = true;
        currentReqId = reqId;
        cancelRequested = false;
        pool.execute(() -> {
            HttpURLConnection c = null;
            File tmp = null;
            try {
                if (url == null || !url.startsWith("https://")) throw new Exception("下载地址必须是 HTTPS");
                if (sha == null || !sha.matches("(?i)[0-9a-f]{64}")) throw new Exception("缺少有效的 SHA-256 校验值");
                File dir = new File(act.getCacheDir(), "updates");
                if (!dir.exists()) dir.mkdirs();
                tmp = new File(dir, "update.apk.part");
                File out = new File(dir, "update.apk");
                if (tmp.exists()) tmp.delete();
                c = (HttpURLConnection) new URL(url).openConnection();
                downloadConn = c;
                c.setConnectTimeout(20000);
                c.setReadTimeout(60000);
                c.setInstanceFollowRedirects(true);
                c.setRequestProperty("User-Agent", "DaFeiYu-Android/1.0");
                c.setRequestProperty("Accept", "application/vnd.android.package-archive,application/octet-stream,*/*");
                int code = c.getResponseCode();
                if (code != 200) throw new Exception("下载失败（HTTP " + code + "）");
                long total = c.getContentLengthLong();
                if (total > 200L * 1024 * 1024) throw new Exception("安装包过大");
                long got = 0;
                long lastEmit = 0;
                byte[] buf = new byte[65536];
                try (InputStream in = c.getInputStream(); FileOutputStream fos = new FileOutputStream(tmp)) {
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        if (cancelRequested || Thread.currentThread().isInterrupted()) throw new Exception("已取消下载");
                        fos.write(buf, 0, n);
                        got += n;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit > 150) {
                            lastEmit = now;
                            JSONObject p = new JSONObject();
                            p.put("id", reqId);
                            p.put("received", got);
                            p.put("total", total);
                            emit("__onUpdateProgress", p.toString());
                        }
                    }
                    fos.flush();
                }
                if (cancelRequested) throw new Exception("已取消下载");
                String actual = Util.sha256File(tmp);
                if (!actual.equalsIgnoreCase(sha)) throw new Exception("安装包校验失败（SHA-256 不匹配），已删除下载文件");
                if (out.exists()) out.delete();
                if (!tmp.renameTo(out)) throw new Exception("无法保存安装包");
                pendingApk = out;
                pendingSha = sha;
                emitDownloaded(reqId, true, "", false);
            } catch (Exception e) {
                if (tmp != null) tmp.delete();
                boolean cancelled = cancelRequested || "已取消下载".equals(e.getMessage());
                emitDownloaded(reqId, false, cancelled ? "已取消下载" : friendly(e), cancelled);
            } finally {
                downloading = false;
                currentReqId = null;
                downloadConn = null;
                cancelRequested = false;
                if (c != null) c.disconnect();
            }
        });
    }

    private void emitDownloaded(String reqId, boolean ok, String error, boolean cancelled) {
        JSONObject o = new JSONObject();
        try {
            o.put("id", reqId);
            o.put("ok", ok);
            o.put("error", error == null ? "" : error);
            o.put("cancelled", cancelled);
        } catch (Exception ignored) {}
        emit("__onUpdateDownloaded", o.toString());
    }

    void cancel(String reqId) {
        if (reqId != null && reqId.equals(currentReqId)) {
            cancelRequested = true;
            HttpURLConnection c = downloadConn;
            if (c != null) {
                try { c.disconnect(); } catch (Exception ignored) {}
            }
        }
    }

    void install() {
        if (closed) return;
        final File apk = pendingApk;
        final String sha = pendingSha;
        if (apk == null || !apk.exists()) {
            emitInstall(false, "没有已下载的更新包，请重新下载", false);
            return;
        }
        pool.execute(() -> {
            try {
                if (!sha.equalsIgnoreCase(Util.sha256File(apk))) throw new Exception("更新包校验失败，请重新下载");
                PackageManager pm = act.getPackageManager();
                PackageInfo cur = pm.getPackageInfo(act.getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES);
                PackageInfo nw = pm.getPackageArchiveInfo(apk.getAbsolutePath(), PackageManager.GET_SIGNING_CERTIFICATES);
                if (nw == null) throw new Exception("安装包无效或已损坏");
                if (!act.getPackageName().equals(nw.packageName)) throw new Exception("安装包包名与当前应用不一致");
                if (nw.getLongVersionCode() <= cur.getLongVersionCode()) throw new Exception("更新包版本不高于当前版本");
                String curSig = signerSha(cur);
                String newSig = signerSha(nw);
                if (curSig == null || !curSig.equals(newSig)) throw new Exception("安装包签名与当前应用不一致，已拒绝安装");
                if (!pm.canRequestPackageInstalls()) {
                    act.runOnUiThread(() -> act.openInstallPermissionSettings());
                    emitInstall(false, "请允许「大肥鱼」安装未知应用，返回后点击「安装更新」重试", true);
                    return;
                }
                PackageInstaller pi = pm.getPackageInstaller();
                PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setAppPackageName(act.getPackageName());
                int sessionId = pi.createSession(params);
                try (PackageInstaller.Session session = pi.openSession(sessionId)) {
                    try (InputStream in = new FileInputStream(apk);
                         OutputStream out = session.openWrite("base.apk", 0, apk.length())) {
                        byte[] buf = new byte[65536];
                        int n;
                        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                        out.flush();
                        session.fsync(out);
                    }
                    Intent intent = new Intent(act, InstallResultReceiver.class);
                    intent.setAction(InstallResultReceiver.ACTION_INSTALL_RESULT);
                    intent.setPackage(act.getPackageName());
                    int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
                    if (Build.VERSION.SDK_INT >= 31) piFlags |= PendingIntent.FLAG_MUTABLE;
                    PendingIntent pending = PendingIntent.getBroadcast(act, sessionId, intent, piFlags);
                    session.commit(pending.getIntentSender());
                }
                JSONObject o = new JSONObject();
                o.put("ok", true);
                o.put("pending", true);
                o.put("message", "已调起系统安装器，请确认覆盖安装");
                emit("__onUpdateInstallResult", o.toString());
            } catch (Exception e) {
                emitInstall(false, "安装失败：" + friendly(e), false);
            }
        });
    }

    private void emitInstall(boolean ok, String message, boolean needPermission) {
        JSONObject o = new JSONObject();
        try {
            o.put("ok", ok);
            o.put("pending", false);
            o.put("needPermission", needPermission);
            o.put("message", message == null ? "" : message);
        } catch (Exception ignored) {}
        emit("__onUpdateInstallResult", o.toString());
    }

    private static String signerSha(PackageInfo pi) {
        Signature[] sigs = null;
        if (pi.signingInfo != null) {
            sigs = pi.signingInfo.getApkContentsSigners();
        }
        if (sigs == null || sigs.length == 0) return null;
        return Util.sha256Hex(sigs[0].toByteArray());
    }

    void shutdown() {
        closed = true;
        cancel(currentReqId);
        pool.shutdownNow();
    }
}
