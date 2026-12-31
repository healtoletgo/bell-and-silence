package com.healtoletgo.bellsilence;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;

/**
 * Save to Files, the share sheet's first choice (NativePlugin.share): Android's own sheet offers the apps that take a
 * file, and none of them need be the phone itself. It asks where (the system's own window), writes the
 * file there, and says how it ended in `ended`. Nothing of it is seen.
 */
public class SaveActivity extends Activity {

    /** How a save ended. */
    interface Ended {
        /** saved: written where the person chose; error: why it was not; neither: they chose no place */
        void with(boolean saved, Exception error);
    }

    /** Who hears it: the share under way. */
    static volatile Ended ended;

    static final String PATH = "path";

    @Override
    protected void onCreate(Bundle was) {
        super.onCreate(was);
        // made again (the phone took it back while the window was open): the window is still up, and answers here
        if (was != null) return;
        File from = new File(getIntent().getStringExtra(PATH));
        try {
            startActivityForResult(
                new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(getIntent().getType())
                    .putExtra(Intent.EXTRA_TITLE, from.getName()),
                1
            );
        } catch (Exception e) {
            end(false, e);
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri to = result == RESULT_OK && data != null ? data.getData() : null;
        if (to == null) {
            end(false, null);
            return;
        }
        File from = new File(getIntent().getStringExtra(PATH));
        // off the main thread: a place may be a cloud's
        new Thread(() -> {
            Exception error = null;
            try (OutputStream out = getContentResolver().openOutputStream(to, "wt")) {
                if (out == null) throw new IOException("The place selected could not be written to");
                Files.copy(from.toPath(), out);
            } catch (Exception e) {
                error = e;
                // no empty or half a file is left there, to be taken for a whole one
                try {
                    DocumentsContract.deleteDocument(getContentResolver(), to);
                } catch (Exception left) {
                    e.addSuppressed(left);
                }
            }
            Exception why = error;
            runOnUiThread(() -> end(why == null, why));
        }).start();
    }

    private void end(boolean saved, Exception error) {
        Ended e = ended;
        if (e != null) e.with(saved, error);
        finish();
    }
}
