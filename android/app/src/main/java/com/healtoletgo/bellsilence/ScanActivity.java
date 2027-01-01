package com.healtoletgo.bellsilence;

import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageProxy;
import androidx.camera.view.CameraController;
import androidx.camera.view.LifecycleCameraController;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.PlanarYUVLuminanceSource;
import com.google.zxing.ReaderException;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import java.nio.ByteBuffer;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The camera, reading the first QR code it sees: its text in the result (TEXT); cancelled when Cancel
 * or Back closed it; a failure in the result (ERROR). The code is read here, on the phone: no
 * picture is kept or sent, and no other service reads it.
 */
public class ScanActivity extends AppCompatActivity {

    static final String TEXT = "text", ERROR = "error";
    private final ExecutorService reading = Executors.newSingleThreadExecutor();
    private final QRCodeReader reader = new QRCodeReader();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        PreviewView preview = new PreviewView(this);
        root.addView(preview);
        Button cancel = new Button(this, null, android.R.attr.borderlessButtonStyle);
        cancel.setText(android.R.string.cancel);
        cancel.setAllCaps(false);
        cancel.setTextColor(Color.WHITE);
        cancel.setTextSize(17);
        cancel.setOnClickListener((v) -> finish());
        int wrap = FrameLayout.LayoutParams.WRAP_CONTENT;
        FrameLayout.LayoutParams at = new FrameLayout.LayoutParams(wrap, wrap, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        root.addView(cancel, at);
        int gap = Math.round(24 * getResources().getDisplayMetrics().density);
        // what to point it at, over the picture
        TextView words = new TextView(this);
        words.setText("On your other device, open Bell & Silence, press ⋯, then Sync, then +. Point this at the code there.");
        words.setTextColor(Color.WHITE);
        words.setTextSize(17);
        words.setGravity(Gravity.CENTER_HORIZONTAL);
        words.setShadowLayer(4, 0, 1, Color.BLACK);
        words.setPadding(gap, 0, gap, 0);
        FrameLayout.LayoutParams above = new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, wrap, Gravity.TOP);
        root.addView(words, above);
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            at.bottomMargin = bars.bottom + gap;
            cancel.setLayoutParams(at);
            above.topMargin = bars.top + gap;
            words.setLayoutParams(above);
            return insets;
        });
        setContentView(root);

        LifecycleCameraController camera = new LifecycleCameraController(this);
        camera.setEnabledUseCases(CameraController.IMAGE_ANALYSIS);
        camera.setImageAnalysisBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST);
        camera.setImageAnalysisAnalyzer(reading, this::read);
        camera
            .getInitializationFuture()
            .addListener(
                () -> {
                    try {
                        if (!camera.hasCamera(camera.getCameraSelector())) end(ERROR, "this device has no camera at its back");
                    } catch (RuntimeException e) {
                        end(ERROR, String.valueOf(e));
                    }
                },
                ContextCompat.getMainExecutor(this)
            );
        preview.setController(camera);
        try {
            camera.bindToLifecycle(this);
        } catch (RuntimeException e) {
            end(ERROR, String.valueOf(e));
        }
    }

    /** One picture: its brightness alone, where a QR code is looked for. */
    private void read(ImageProxy image) {
        try (image) {
            ImageProxy.PlaneProxy y = image.getPlanes()[0];
            ByteBuffer from = y.getBuffer();
            int stride = y.getRowStride(), w = image.getWidth(), h = image.getHeight();
            byte[] light = new byte[stride * h];
            from.get(light, 0, Math.min(from.remaining(), light.length));
            PlanarYUVLuminanceSource source = new PlanarYUVLuminanceSource(light, stride, h, 0, 0, w, h, false);
            String text = reader.decode(new BinaryBitmap(new HybridBinarizer(source))).getText();
            runOnUiThread(() -> end(TEXT, text));
        } catch (ReaderException e) {
            // quiet: no code in this picture; the next is looked at
        }
    }

    private void end(String key, String value) {
        if (isFinishing()) return;
        setResult(RESULT_OK, new Intent().putExtra(key, value));
        finish();
    }

    @Override
    protected void onDestroy() {
        reading.shutdown();
        super.onDestroy();
    }
}
