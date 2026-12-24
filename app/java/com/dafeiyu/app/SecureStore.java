package com.dafeiyu.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Stores the DeepSeek API key encrypted with an AES-GCM key that lives in the
 * Android Keystore and never leaves the device.
 */
class SecureStore {
    private static final String PREFS = "dafeiyu_secure";
    private static final String ALIAS = "dafeiyu_api_key";
    private static final String K_IV = "api_key_iv";
    private static final String K_CT = "api_key_ct";

    private final Context ctx;

    SecureStore(Context ctx) {
        this.ctx = ctx.getApplicationContext();
    }

    private SharedPreferences prefs() {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(ALIAS)) {
            return (SecretKey) ks.getKey(ALIAS, null);
        }
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
                .build();
        kg.init(spec);
        return kg.generateKey();
    }

    synchronized void saveApiKey(String key) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, key());
        byte[] iv = c.getIV();
        byte[] ct = c.doFinal(key.getBytes(StandardCharsets.UTF_8));
        prefs().edit()
                .putString(K_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
                .putString(K_CT, Base64.encodeToString(ct, Base64.NO_WRAP))
                .apply();
    }

    synchronized String getApiKey() {
        try {
            String iv = prefs().getString(K_IV, null);
            String ct = prefs().getString(K_CT, null);
            if (iv == null || ct == null) return null;
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            byte[] pt = c.doFinal(Base64.decode(ct, Base64.NO_WRAP));
            return new String(pt, StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }

    synchronized void clear() {
        prefs().edit().remove(K_IV).remove(K_CT).apply();
    }

    static String mask(String key) {
        if (key == null) return "";
        int n = key.length();
        if (n <= 8) return "••••••••";
        return key.substring(0, 3) + "••••••••••••••••" + key.substring(n - 4);
    }
}
