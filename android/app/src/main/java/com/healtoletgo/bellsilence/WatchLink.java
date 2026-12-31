package com.healtoletgo.bellsilence;

import android.content.Context;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.wearable.Asset;
import com.google.android.gms.wearable.DataClient;
import com.google.android.gms.wearable.DataEvent;
import com.google.android.gms.wearable.DataEventBuffer;
import com.google.android.gms.wearable.DataItem;
import com.google.android.gms.wearable.DataItemBuffer;
import com.google.android.gms.wearable.Node;
import com.google.android.gms.wearable.NodeClient;
import com.google.android.gms.wearable.PutDataRequest;
import com.google.android.gms.wearable.Wearable;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The phone's end of the Data Layer with a Wear OS watch (docs/design/wear.md, "What travels").
 * Out: /catalog and /bell/{key}. In: /session/{id}, offered to the page until it says it took it
 * (the item is deleted then, and the watch sends the next), and /problem/{when}, shown and deleted.
 * A phone with no Wear OS app has no Data Layer: that is a note, not a failure.
 */
final class WatchLink implements DataClient.OnDataChangedListener {

    interface Tell {
        void session(String id, String json);
        void problem(JSObject problem);
        void problem(String doing, Exception e);
        void note(String doing, Exception e);
    }

    interface Done {
        /** null: done */
        void done(Exception e);
    }

    /** the one listening, for a debug build's stand-in for a watch (PretendWatch) */
    static WatchLink live;

    private final Context context;
    private final DataClient data;
    private final Tell tell;

    WatchLink(Context context, Tell tell) {
        this.tell = tell;
        this.context = context;
        data = Wearable.getDataClient(context);
        live = this;
        data.addListener(this).addOnFailureListener(e -> failed("listen for your watch", e));
        look();
    }

    /** This phone has no Data Layer (no Wear OS app). */
    static boolean absent(Exception e) {
        return e instanceof ApiException && ((ApiException) e).getStatusCode() == CommonStatusCodes.API_NOT_CONNECTED ||
            e instanceof ApiException && ((ApiException) e).getStatusCode() == 17; // API_UNAVAILABLE
    }

    private void failed(String doing, Exception e) {
        if (absent(e)) tell.note(doing, e);
        else tell.problem(doing, e);
    }

    interface There {
        /** this phone's node, and the watches connected to it now */
        void there(String phone, List<String> watches);
    }

    /** Asked before anything is made for a watch: a failure (absent too) goes to `done`. */
    void who(There there, Done done) {
        NodeClient nodes = Wearable.getNodeClient(context);
        nodes
            .getLocalNode()
            .addOnSuccessListener(phone ->
                nodes
                    .getConnectedNodes()
                    .addOnSuccessListener(found -> {
                        List<String> watches = new ArrayList<>();
                        for (Node node : found) watches.add(node.getId());
                        there.there(phone.getId(), watches);
                    })
                    .addOnFailureListener(done::done)
            )
            .addOnFailureListener(done::done);
    }

    void put(String path, String name, byte[] bytes, Done done) {
        PutDataRequest request = PutDataRequest.create(path);
        request.putAsset(name, Asset.createFromBytes(bytes));
        request.setUrgent();
        data
            .putDataItem(request)
            .addOnSuccessListener(item -> done.done(null))
            // absent too: the page must not count it as sent
            .addOnFailureListener(done::done);
    }

    void took(String id, Done done) {
        data
            .deleteDataItems(Uri.parse("wear://*/session/" + id))
            .addOnSuccessListener(n -> done.done(null))
            .addOnFailureListener(e -> quietly("tell your watch a session arrived", e, done));
    }

    private void quietly(String doing, Exception e, Done done) {
        if (absent(e)) {
            tell.note(doing, e);
            done.done(null);
        } else done.done(e);
    }

    /** Everything from the watch that is waiting, in the order it was sent. */
    void look() {
        data
            .getDataItems()
            .addOnSuccessListener((DataItemBuffer items) -> {
                for (DataItem item : items) take(item);
                items.release();
            })
            .addOnFailureListener(e -> failed("look for your watch’s sessions", e));
    }

    @Override
    public void onDataChanged(DataEventBuffer events) {
        for (DataEvent event : events) if (event.getType() == DataEvent.TYPE_CHANGED) take(event.getDataItem());
    }

    private void take(DataItem item) {
        String path = item.getUri().getPath();
        // a problem is shown once and cleared; a session stays until the page says it took it
        if (path != null && take(path, item.getData()) && path.startsWith("/problem/")) data
            .deleteDataItems(item.getUri())
            .addOnFailureListener(e -> failed("clear a failure your watch sent", e));
    }

    /** What the watch sent at `path`, told to the page; false when it is not a watch's. */
    boolean take(String path, byte[] bytes) {
        if (!(path.startsWith("/session/") || path.startsWith("/problem/"))) return false;
        String text = bytes == null ? "" : new String(bytes, StandardCharsets.UTF_8);
        if (path.startsWith("/session/")) {
            tell.session(path.substring("/session/".length()), text);
            return true;
        }
        try {
            JSONObject p = new JSONObject(text);
            String watch = "On the watch: build " + p.getString("build") + ", " + p.getString("device");
            tell.problem(
                new JSObject()
                    .put("doing", p.getString("doing"))
                    .put("error", p.getString("error"))
                    .put("trace", watch + "\n" + p.getString("trace"))
                    .put("internal", false)
            );
        } catch (JSONException e) {
            tell.problem("read a failure your watch sent", e);
        }
        return true;
    }

    void close() {
        data.removeListener(this).addOnFailureListener(e -> failed("stop listening for your watch", e));
    }
}
