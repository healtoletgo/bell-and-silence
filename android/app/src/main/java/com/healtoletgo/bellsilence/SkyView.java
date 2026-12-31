package com.healtoletgo.bellsilence;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewAssetLoader;
import com.getcapacitor.JSObject;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The sky outside the app (src/sky/page.ts, docs/design/sky.md): the one web view set-up, the one
 * setting (Scene), and the failures kept until the app is opened, which says them (NativePlugin).
 */
final class SkyView {

    static final String TAG = "BellSilence";
    /** The colour under everything: never white, whatever fails. */
    static final int GROUND = Color.rgb(4, 5, 13);
    private static final String PAGE = "https://appassets.androidplatform.net/assets/public/sky/index.html";
    private static final int KEPT = 20;

    interface Watcher {
        /** The first picture is drawn. */
        void ready();
        /** The page cannot be shown; already logged. */
        void failed();
        /** The web view's process is gone, and it with it; already logged. */
        void gone();
    }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("sky", Context.MODE_PRIVATE);
    }

    static String scene(Context c) {
        return prefs(c).getString("scene", "hills");
    }

    /** The scenes as the app's catalog names them (written by the build): {id, name} each. */
    static List<String[]> scenes(Context c) throws IOException, JSONException {
        try (BufferedReader in = new BufferedReader(
            new InputStreamReader(c.getAssets().open("public/sky/scenes.json"), StandardCharsets.UTF_8))) {
            JSONArray all = new JSONArray(in.lines().collect(Collectors.joining("\n")));
            List<String[]> scenes = new ArrayList<>();
            for (int i = 0; i < all.length(); i++) {
                JSONObject s = all.getJSONObject(i);
                scenes.add(new String[] { s.getString("id"), s.getString("name") });
            }
            return scenes;
        }
    }

    /** A failure, logged and kept (the latest of each, a few at most) for the app's messages. */
    static synchronized void problem(Context c, String doing, String error, String trace) {
        Log.e(TAG, "Could not " + doing + ": " + error + "\n" + trace);
        try {
            JSONArray kept = new JSONArray(prefs(c).getString("problems", "[]"));
            JSONArray next = new JSONArray();
            for (int i = Math.max(0, kept.length() - KEPT + 1); i < kept.length(); i++) {
                JSONObject p = kept.getJSONObject(i);
                if (!(p.getString("doing").equals(doing) && p.getString("error").equals(error))) next.put(p);
            }
            next.put(new JSONObject().put("doing", doing).put("error", error).put("trace", trace));
            prefs(c).edit().putString("problems", next.toString()).apply();
        } catch (JSONException e) {
            Log.e(TAG, "Could not keep that failure for the app’s messages", e);
        }
    }

    static void problem(Context c, String doing, Exception e) {
        StringWriter trace = new StringWriter();
        e.printStackTrace(new PrintWriter(trace));
        problem(c, doing, String.valueOf(e), trace.toString());
    }

    /** The kept failures, which are then no longer kept. */
    static synchronized List<JSObject> takeProblems(Context c) {
        List<JSObject> all = new ArrayList<>();
        try {
            JSONArray kept = new JSONArray(prefs(c).getString("problems", "[]"));
            for (int i = 0; i < kept.length(); i++) all.add(JSObject.fromJSONObject(kept.getJSONObject(i)));
        } catch (JSONException e) {
            Log.e(TAG, "Could not read the screen saver’s failures", e);
            all.add(new JSObject().put("doing", "read the screensaver’s failures").put("error", String.valueOf(e)));
        }
        prefs(c).edit().remove("problems").apply();
        return all;
    }

    /**
     * A web view on the sky page, its query after the address. `what` names it in failures
     * ("screensaver"). Making it throws when the system has no web view (or is updating it).
     */
    @SuppressLint("SetJavaScriptEnabled")
    static WebView make(Context c, String query, String what, Watcher watcher) {
        WebView web = new WebView(c);
        // not web.post: a view attached to no window (the wallpaper's) never runs what is posted to it
        Handler main = new Handler(Looper.getMainLooper());
        web.setBackgroundColor(GROUND);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(c))
            .build();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return assets.shouldInterceptRequest(r.getUrl());
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (!r.isForMainFrame()) return;
                problem(c, "draw the " + what, r.getUrl() + ": " + e.getDescription(), "");
                watcher.failed();
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                problem(c, "draw the " + what,
                    "the system stopped its web view (" + (d.didCrash() ? "it crashed" : "to free memory") + ")", "");
                watcher.gone();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                String line = m.message() + " (line " + m.lineNumber() + ")";
                if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.e(TAG, line);
                else Log.i(TAG, line);
                return true;
            }
        });
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void ready() {
                main.post(watcher::ready);
            }

            @JavascriptInterface
            public void problem(String doing, String error, String trace) {
                String as = doing.replace("screensaver", what);
                SkyView.problem(c, as, error, trace);
                // a page that cannot draw has no picture coming; a scene's own fallback (the nebula) still does
                if (as.equals("draw the " + what)) main.post(watcher::failed);
            }
        }, "SkyNative");
        web.loadUrl(PAGE + "?" + query);
        return web;
    }
}
