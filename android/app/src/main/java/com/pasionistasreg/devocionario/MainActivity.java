package com.pasionistasreg.devocionario;

import android.content.Intent;
import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.drawable.Drawable;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.WebSettings;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private int topBarInset = 0;
    private int bottomBarInset = 0;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PrayerAudioPlugin.class);
        super.onCreate(savedInstanceState);
        applySystemBarsInsets();
        handleLaunchRouteIntent(getIntent(), false);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleLaunchRouteIntent(intent, true);
    }

    private void handleLaunchRouteIntent(Intent intent, boolean isNewIntent) {
        if (intent == null) return;
        String route = intent.getStringExtra(RelojWidgetProvider.EXTRA_ROUTE);
        if (route != null && !route.isEmpty()) {
            intent.removeExtra(RelojWidgetProvider.EXTRA_ROUTE);
            PrayerAudioPlugin.dispatchRoute(route);
            return;
        }
        if (isNewIntent && Intent.ACTION_MAIN.equals(intent.getAction()) && !PrayerAudioService.isRunning()) {
            PrayerAudioPlugin.dispatchRoute("#daily-autoplay");
        }
    }

    private void applySystemBarsInsets() {
        Window window = getWindow();
        // Compatibilidad limpia con Android 15 (Edge-to-Edge obligatorio):
        // reserva espacio real para la barra de estado (carmesí) y la barra de navegación (oscura)
        // sin que el reloj, la batería o los gestos se monten sobre la interfaz.
        WindowCompat.setDecorFitsSystemWindows(window, false);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        View content = findViewById(android.R.id.content);
        if (content == null) return;

        final Paint topPaint = new Paint();
        topPaint.setColor(0xFF8B1D1D);
        final Paint bottomPaint = new Paint();
        bottomPaint.setColor(0xFF1A1514);

        content.setBackground(new Drawable() {
            @Override
            public void draw(@NonNull Canvas canvas) {
                int w = getBounds().width();
                int h = getBounds().height();
                if (topBarInset > 0) {
                    canvas.drawRect(0, 0, w, topBarInset, topPaint);
                }
                if (bottomBarInset > 0) {
                    canvas.drawRect(0, Math.max(0, h - bottomBarInset), w, h, bottomPaint);
                }
            }

            @Override
            public void setAlpha(int alpha) {}

            @Override
            public void setColorFilter(@Nullable ColorFilter colorFilter) {}

            @Override
            public int getOpacity() {
                return PixelFormat.OPAQUE;
            }
        });

        ViewCompat.setOnApplyWindowInsetsListener(content, (v, windowInsets) -> {
            Insets bars = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            topBarInset = bars.top;
            bottomBarInset = bars.bottom;
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            v.invalidate();
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(content);
    }

    @Override
    public void onStart() {
        super.onStart();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebSettings settings = this.bridge.getWebView().getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        RelojWidgetProvider.refreshAll(this);
        RelojAnalogWidgetProvider.refreshAll(this);
        if (PrayerAudioService.isRunning()) {
            PrayerAudioPlugin.notifyStateChanged(PrayerAudioService.getSnapshot());
        }
    }
}
