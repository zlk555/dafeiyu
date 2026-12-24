package com.dafeiyu.app;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.WebResourceResponse;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.UUID;

class ImageStore {
    private static final int MAX_SIDE = 2048;

    private ImageStore() {}

    static File dir(Context ctx) {
        File d = new File(ctx.getFilesDir(), "images");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    static File fileFor(Context ctx, String id) {
        if (id == null || !id.matches("[a-zA-Z0-9_-]{1,80}")) return null;
        return new File(dir(ctx), id + ".jpg");
    }

    static JSONObject importImage(Context ctx, Uri uri) throws Exception {
        String name = "image.jpg";
        try (Cursor c = ctx.getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                String n = c.getString(0);
                if (n != null && !n.isEmpty()) name = n;
            }
        } catch (Exception ignored) {}
        if (name.length() > 80) name = name.substring(0, 80);

        int orientation = ExifInterface.ORIENTATION_NORMAL;
        try (InputStream is = ctx.getContentResolver().openInputStream(uri)) {
            if (is != null) {
                ExifInterface exif = new ExifInterface(is);
                orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
            }
        } catch (Exception ignored) {}

        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        try (InputStream is = ctx.getContentResolver().openInputStream(uri)) {
            if (is == null) throw new Exception("无法打开图片");
            BitmapFactory.decodeStream(is, null, bounds);
        }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw new Exception("无法解析图片（格式不支持或文件损坏）");

        int maxSide = Math.max(bounds.outWidth, bounds.outHeight);
        int sample = 1;
        while (maxSide / sample > 4096) sample *= 2;

        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = sample;
        opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
        Bitmap bmp;
        try (InputStream is = ctx.getContentResolver().openInputStream(uri)) {
            if (is == null) throw new Exception("无法打开图片");
            bmp = BitmapFactory.decodeStream(is, null, opts);
        }
        if (bmp == null) throw new Exception("无法解析图片");

        Matrix m = new Matrix();
        switch (orientation) {
            case ExifInterface.ORIENTATION_ROTATE_90: m.postRotate(90); break;
            case ExifInterface.ORIENTATION_ROTATE_180: m.postRotate(180); break;
            case ExifInterface.ORIENTATION_ROTATE_270: m.postRotate(270); break;
            case ExifInterface.ORIENTATION_FLIP_HORIZONTAL: m.postScale(-1, 1); break;
            case ExifInterface.ORIENTATION_FLIP_VERTICAL: m.postScale(1, -1); break;
            case ExifInterface.ORIENTATION_TRANSPOSE: m.postRotate(90); m.postScale(-1, 1); break;
            case ExifInterface.ORIENTATION_TRANSVERSE: m.postRotate(270); m.postScale(-1, 1); break;
            default: break;
        }
        Bitmap rotated = bmp;
        if (!m.isIdentity()) {
            rotated = Bitmap.createBitmap(bmp, 0, 0, bmp.getWidth(), bmp.getHeight(), m, true);
            if (rotated != bmp) bmp.recycle();
        }

        int w = rotated.getWidth();
        int h = rotated.getHeight();
        int side = Math.max(w, h);
        if (side > MAX_SIDE) {
            float sc = MAX_SIDE / (float) side;
            int nw = Math.max(1, Math.round(w * sc));
            int nh = Math.max(1, Math.round(h * sc));
            Bitmap scaled = Bitmap.createScaledBitmap(rotated, nw, nh, true);
            if (scaled != rotated) rotated.recycle();
            rotated = scaled;
            w = nw;
            h = nh;
        }

        Bitmap outBmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(outBmp);
        canvas.drawColor(Color.WHITE);
        canvas.drawBitmap(rotated, 0, 0, null);
        if (outBmp != rotated) rotated.recycle();

        String id = UUID.randomUUID().toString().replace("-", "");
        File file = new File(dir(ctx), id + ".jpg");
        try (FileOutputStream fos = new FileOutputStream(file)) {
            outBmp.compress(Bitmap.CompressFormat.JPEG, 86, fos);
        }
        outBmp.recycle();

        JSONObject o = new JSONObject();
        o.put("id", id);
        o.put("url", "https://appassets.local/img/" + id + ".jpg");
        o.put("name", name);
        o.put("width", w);
        o.put("height", h);
        o.put("size", file.length());
        o.put("mediaType", "image/jpeg");
        return o;
    }

    static WebResourceResponse serve(Context ctx, String filename) {
        try {
            if (filename == null || !filename.matches("[a-zA-Z0-9_-]{1,80}\\.jpg")) return null;
            File f = new File(dir(ctx), filename);
            if (!f.exists() || !f.isFile()) return null;
            return new WebResourceResponse("image/jpeg", null, new FileInputStream(f));
        } catch (Exception e) {
            return null;
        }
    }

    static void savePng(Context ctx, String base64, String name) throws Exception {
        String pure = base64 == null ? "" : base64;
        int comma = pure.indexOf(',');
        if (pure.startsWith("data:") && comma >= 0) pure = pure.substring(comma + 1);
        byte[] bytes = Base64.decode(pure, Base64.DEFAULT);
        if (bytes.length == 0) throw new Exception("图像数据为空");
        if (bytes.length > 30 * 1024 * 1024) throw new Exception("图像过大");

        String fn = name == null || name.trim().isEmpty() ? "dafeiyu.png" : name.trim();
        fn = fn.replaceAll("[^a-zA-Z0-9._\\-\\u4e00-\\u9fa5]", "_");
        if (!fn.toLowerCase().endsWith(".png")) fn = fn + ".png";

        ContentValues v = new ContentValues();
        v.put(MediaStore.Images.Media.DISPLAY_NAME, fn);
        v.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
        v.put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/大肥鱼");
        v.put(MediaStore.Images.Media.IS_PENDING, 1);
        Uri uri = ctx.getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
        if (uri == null) throw new Exception("无法创建图片文件");
        try (OutputStream os = ctx.getContentResolver().openOutputStream(uri)) {
            if (os == null) throw new Exception("无法写入图片文件");
            os.write(bytes);
            os.flush();
        } catch (Exception e) {
            try { ctx.getContentResolver().delete(uri, null, null); } catch (Exception ignored) {}
            throw e;
        }
        ContentValues done = new ContentValues();
        done.put(MediaStore.Images.Media.IS_PENDING, 0);
        ctx.getContentResolver().update(uri, done, null, null);
    }

    static boolean clear(Context ctx) {
        File d = dir(ctx);
        File[] files = d.listFiles();
        boolean any = false;
        if (files != null) {
            for (File f : files) {
                if (f.isFile() && f.getName().endsWith(".jpg")) {
                    if (f.delete()) any = true;
                }
            }
        }
        return any;
    }
}
