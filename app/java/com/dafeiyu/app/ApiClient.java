package com.dafeiyu.app;

import android.content.Context;
import android.util.Base64;
import android.util.Log;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Talks to the official DeepSeek Anthropic-compatible Messages API and pipes
 * SSE events to the WebView. No third-party AI or search provider is used.
 */
class ApiClient {
    private static final String TAG = "DaFeiYu";
    private static final String ENDPOINT = "https://api.deepseek.com/anthropic/v1/messages";
    private static final String MODELS_ENDPOINT = "https://api.deepseek.com/models";

    private final Context ctx;
    private final WebView webView;
    private final SecureStore secure;
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private final ConcurrentHashMap<String, Call> active = new ConcurrentHashMap<>();
    private volatile boolean closed = false;

    private static class Call {
        final HttpURLConnection conn;
        volatile boolean aborted;
        Call(HttpURLConnection c) { this.conn = c; }
    }

    ApiClient(Context ctx, WebView webView, SecureStore secure) {
        this.ctx = ctx.getApplicationContext();
        this.webView = webView;
        this.secure = secure;
    }

    void shutdown() {
        closed = true;
        pool.shutdownNow();
        for (Call c : active.values()) {
            c.aborted = true;
            try { c.conn.disconnect(); } catch (Exception ignored) {}
        }
        active.clear();
    }

    private void js(String script) {
        if (closed) return;
        webView.post(() -> {
            if (!closed) {
                try { webView.evaluateJavascript(script, null); } catch (Exception ignored) {}
            }
        });
    }

    private void emit(String reqId, String type, String data) {
        js("window.__onStream&&window.__onStream(" + JSONObject.quote(reqId) + "," + JSONObject.quote(type) + "," + JSONObject.quote(data) + ")");
    }

    private static String errorJson(String message) {
        try {
            JSONObject o = new JSONObject();
            o.put("message", message == null ? "" : message);
            return o.toString();
        } catch (Exception e) {
            return "{\"message\":\"\"}";
        }
    }

    void send(final String reqId, final String payloadJson) {
        if (closed) return;
        pool.execute(() -> {
            HttpURLConnection c = null;
            Call call = null;
            try {
                String key = secure.getApiKey();
                if (key == null || key.trim().isEmpty()) {
                    emit(reqId, "client_error", errorJson("未配置 API Key，请先在设置中填写 DeepSeek API Key。"));
                    emit(reqId, "end", "{}");
                    return;
                }
                JSONObject payload = new JSONObject(payloadJson);
                preparePayload(payload);
                byte[] body = payload.toString().getBytes(StandardCharsets.UTF_8);

                c = (HttpURLConnection) new URL(ENDPOINT).openConnection();
                c.setRequestMethod("POST");
                c.setConnectTimeout(20000);
                c.setReadTimeout(600000);
                c.setUseCaches(false);
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                c.setRequestProperty("Accept", "text/event-stream");
                c.setRequestProperty("x-api-key", key.trim());
                c.setRequestProperty("anthropic-version", "2023-06-01");
                c.setRequestProperty("User-Agent", "DaFeiYu-Android/1.0");
                c.setFixedLengthStreamingMode(body.length);
                call = new Call(c);
                active.put(reqId, call);
                if (call.aborted) throw new IOException("aborted");

                try (OutputStream os = c.getOutputStream()) {
                    os.write(body);
                    os.flush();
                }

                int code = c.getResponseCode();
                if (code < 200 || code >= 300) {
                    String errBody = "";
                    try (InputStream es = c.getErrorStream()) {
                        if (es != null) errBody = Util.readAll(es);
                    } catch (Exception ignored) {}
                    JSONObject o = new JSONObject();
                    o.put("status", code);
                    o.put("message", extractError(errBody));
                    o.put("raw", errBody.length() > 2000 ? errBody.substring(0, 2000) : errBody);
                    emit(reqId, "http_error", o.toString());
                    emit(reqId, "end", "{}");
                    return;
                }

                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8), 16384)) {
                    String event = null;
                    StringBuilder data = null;
                    String line;
                    while ((line = reader.readLine()) != null) {
                        if (call.aborted) break;
                        if (line.isEmpty()) {
                            if (data != null) dispatch(reqId, event, data.toString(), call);
                            event = null;
                            data = null;
                            continue;
                        }
                        if (line.startsWith(":")) continue;
                        if (line.startsWith("event:")) {
                            event = line.substring(6).trim();
                        } else if (line.startsWith("data:")) {
                            String d = line.substring(5);
                            if (d.startsWith(" ")) d = d.substring(1);
                            if (data == null) data = new StringBuilder();
                            else data.append("\n");
                            data.append(d);
                        }
                    }
                    if (data != null && !call.aborted) dispatch(reqId, event, data.toString(), call);
                }
                if (!call.aborted) emit(reqId, "end", "{}");
            } catch (Exception e) {
                if (call == null || !call.aborted) {
                    Log.w(TAG, "send failed", e);
                    emit(reqId, "net_error", errorJson(networkMessage(e)));
                    emit(reqId, "end", "{}");
                }
            } finally {
                active.remove(reqId);
                if (c != null) {
                    try { c.disconnect(); } catch (Exception ignored) {}
                }
            }
        });
    }

    private void dispatch(String reqId, String eventName, String data, Call call) {
        if (call.aborted) return;
        String type = eventName == null ? "" : eventName;
        try {
            JSONObject o = new JSONObject(data);
            String t = o.optString("type", "");
            if (!t.isEmpty()) type = t;
            else if (o.has("error")) type = "error";
        } catch (Exception e) {
            // Non-JSON frame: keep the SSE event name.
        }
        if (type == null || type.isEmpty()) type = "message";
        emit(reqId, type, data);
    }

    /** Replaces local image references with inline base64 image blocks right before sending. */
    private void preparePayload(JSONObject payload) throws Exception {
        JSONArray msgs = payload.optJSONArray("messages");
        if (msgs == null) return;
        for (int i = 0; i < msgs.length(); i++) {
            JSONObject m = msgs.optJSONObject(i);
            if (m == null || !"user".equals(m.optString("role"))) continue;
            JSONArray arr = m.optJSONArray("content");
            if (arr == null) continue;
            JSONArray out = new JSONArray();
            for (int j = 0; j < arr.length(); j++) {
                JSONObject b = arr.optJSONObject(j);
                if (b == null) continue;
                String t = b.optString("type");
                if ("text".equals(t)) {
                    JSONObject nb = new JSONObject();
                    nb.put("type", "text");
                    nb.put("text", b.optString("text", ""));
                    out.put(nb);
                } else if ("image_ref".equals(t)) {
                    String id = b.optString("imageId", "");
                    File f = ImageStore.fileFor(ctx, id);
                    if (f == null || !f.exists()) throw new Exception("历史图片文件已丢失，无法发送");
                    byte[] bytes = Util.readBytes(f);
                    if (bytes.length > 30L * 1024 * 1024) throw new Exception("图片过大（超过 30MB）");
                    JSONObject src = new JSONObject();
                    src.put("type", "base64");
                    src.put("media_type", b.optString("mediaType", "image/jpeg"));
                    src.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP));
                    JSONObject nb = new JSONObject();
                    nb.put("type", "image");
                    nb.put("source", src);
                    out.put(nb);
                } else if ("image".equals(t) || "document".equals(t)) {
                    out.put(b);
                }
            }
            m.put("content", out);
        }
    }

    void abort(String reqId) {
        Call call = active.get(reqId);
        if (call != null) {
            call.aborted = true;
            try { call.conn.disconnect(); } catch (Exception ignored) {}
        }
    }

    void testConnection() {
        pool.execute(() -> {
            JSONObject res = new JSONObject();
            boolean ok = false;
            String msg = "";
            long t0 = System.currentTimeMillis();
            HttpURLConnection c = null;
            try {
                String key = secure.getApiKey();
                if (key == null || key.trim().isEmpty()) throw new Exception("未配置 API Key");
                c = (HttpURLConnection) new URL(MODELS_ENDPOINT).openConnection();
                c.setConnectTimeout(15000);
                c.setReadTimeout(20000);
                c.setRequestProperty("Authorization", "Bearer " + key.trim());
                c.setRequestProperty("Accept", "application/json");
                c.setRequestProperty("User-Agent", "DaFeiYu-Android/1.0");
                int code = c.getResponseCode();
                String body = "";
                try (InputStream is = code >= 400 ? c.getErrorStream() : c.getInputStream()) {
                    if (is != null) body = Util.readAll(is);
                } catch (Exception ignored) {}
                if (code == 200) {
                    ok = true;
                    msg = "连接成功";
                } else if (code == 401) {
                    msg = "API Key 无效或已过期（HTTP 401）";
                } else {
                    msg = "HTTP " + code + "：" + extractError(body);
                }
            } catch (Exception e) {
                msg = networkMessage(e);
            } finally {
                if (c != null) c.disconnect();
            }
            long ms = System.currentTimeMillis() - t0;
            try {
                res.put("ok", ok);
                res.put("message", msg);
                res.put("latency", ms);
            } catch (Exception ignored) {}
            js("window.__onTestResult&&window.__onTestResult(" + res + ")");
        });
    }

    /** GET https://api.deepseek.com/user/balance — official balance endpoint (no token usage). */
    void fetchBalance() {
        pool.execute(() -> {
            JSONObject res = new JSONObject();
            HttpURLConnection c = null;
            long t0 = System.currentTimeMillis();
            try {
                String key = secure.getApiKey();
                if (key == null || key.trim().isEmpty()) throw new Exception("未配置 API Key");
                c = (HttpURLConnection) new URL("https://api.deepseek.com/user/balance").openConnection();
                c.setConnectTimeout(15000);
                c.setReadTimeout(20000);
                c.setRequestProperty("Authorization", "Bearer " + key.trim());
                c.setRequestProperty("Accept", "application/json");
                c.setRequestProperty("User-Agent", "DaFeiYu-Android/1.0");
                int code = c.getResponseCode();
                String body = "";
                try (InputStream is = code >= 400 ? c.getErrorStream() : c.getInputStream()) {
                    if (is != null) body = Util.readAll(is);
                } catch (Exception ignored) {}
                if (code == 200) {
                    JSONObject o = new JSONObject(body);
                    res.put("ok", true);
                    res.put("isAvailable", o.optBoolean("is_available", false));
                    JSONArray infos = o.optJSONArray("balance_infos");
                    JSONArray balances = new JSONArray();
                    if (infos != null) {
                        for (int i = 0; i < infos.length(); i++) {
                            JSONObject info = infos.optJSONObject(i);
                            if (info == null) continue;
                            JSONObject b = new JSONObject();
                            b.put("currency", info.optString("currency", ""));
                            b.put("total", info.optString("total_balance", "0"));
                            b.put("granted", info.optString("granted_balance", "0"));
                            b.put("toppedUp", info.optString("topped_up_balance", "0"));
                            balances.put(b);
                        }
                    }
                    res.put("balances", balances);
                    res.put("latency", System.currentTimeMillis() - t0);
                } else if (code == 401) {
                    res.put("ok", false);
                    res.put("message", "API Key 无效或已过期（HTTP 401）");
                } else {
                    res.put("ok", false);
                    res.put("message", "查询余额失败（HTTP " + code + "）：" + extractError(body));
                }
            } catch (Exception e) {
                try {
                    res.put("ok", false);
                    res.put("message", networkMessage(e));
                } catch (Exception ignored) {}
            } finally {
                if (c != null) c.disconnect();
            }
            js("window.__onBalance&&window.__onBalance(" + res + ")");
        });
    }

    static String extractError(String body) {
        if (body == null) return "";
        try {
            JSONObject o = new JSONObject(body);
            JSONObject e = o.optJSONObject("error");
            if (e != null) {
                String m = e.optString("message", "");
                String t = e.optString("type", "");
                if (m.isEmpty()) return t.isEmpty() ? "请求失败" : t;
                return m;
            }
            String m = o.optString("message", "");
            if (!m.isEmpty()) return m;
        } catch (Exception ignored) {}
        String b = body.trim();
        return b.length() > 300 ? b.substring(0, 300) : b;
    }

    static String networkMessage(Throwable e) {
        String name = e.getClass().getSimpleName();
        if (name.contains("UnknownHost")) return "网络连接失败：无法解析 api.deepseek.com，请检查网络。";
        if (name.contains("Timeout")) return "请求超时，请检查网络后重试。";
        if (name.contains("SSL") || name.contains("Cert")) return "安全连接失败（SSL），请检查系统时间或网络。";
        if (name.contains("Connect")) return "无法连接 DeepSeek 服务器，请检查网络。";
        String m = e.getMessage();
        return (m == null || m.isEmpty()) ? "网络请求失败" : ("网络请求失败：" + m);
    }
}
