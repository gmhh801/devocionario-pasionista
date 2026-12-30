package com.pasionistasreg.devocionario;

import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.os.Build;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

@CapacitorPlugin(name = "PrayerAudio")
public class PrayerAudioPlugin extends Plugin {
    private static volatile PrayerAudioPlugin activeInstance;
    private static volatile String pendingRoute = null;

    @Override
    public void load() {
        activeInstance = this;
    }

    public static void dispatchRoute(String route) {
        if (route == null || route.isEmpty()) return;
        PrayerAudioPlugin inst = activeInstance;
        if (inst != null) {
            pendingRoute = null;
            JSObject js = new JSObject();
            js.put("route", route);
            inst.notifyListeners("routeRequested", js);
        } else {
            pendingRoute = route;
        }
    }

    @PluginMethod
    public void consumePendingRoute(PluginCall call) {
        JSObject js = new JSObject();
        js.put("route", pendingRoute != null ? pendingRoute : "");
        pendingRoute = null;
        call.resolve(js);
    }

    public static void notifyStateChanged(JSONObject snapshot) {
        PrayerAudioPlugin inst = activeInstance;
        if (inst == null || snapshot == null) return;
        try {
            JSObject js = JSObject.fromJSONObject(snapshot);
            inst.notifyListeners("stateChanged", js);
        } catch (Exception ignored) {
        }
    }

    @PluginMethod
    public void playQueue(PluginCall call) {
        Context ctx = getContext();
        Intent intent = new Intent(ctx, PrayerAudioService.class);
        intent.setAction(PrayerAudioService.ACTION_PLAY_QUEUE);
        intent.putExtra(PrayerAudioService.EXTRA_PAYLOAD, call.getData().toString());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            ctx.startForegroundService(intent);
        } else {
            ctx.startService(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void togglePlayPause(PluginCall call) {
        sendSimpleAction(PrayerAudioService.ACTION_TOGGLE);
        call.resolve();
    }

    @PluginMethod
    public void next(PluginCall call) {
        sendSimpleAction(PrayerAudioService.ACTION_NEXT);
        call.resolve();
    }

    @PluginMethod
    public void prev(PluginCall call) {
        sendSimpleAction(PrayerAudioService.ACTION_PREV);
        call.resolve();
    }

    @PluginMethod
    public void setOptions(PluginCall call) {
        if (!PrayerAudioService.isRunning()) {
            call.resolve();
            return;
        }
        Context ctx = getContext();
        Intent intent = new Intent(ctx, PrayerAudioService.class);
        intent.setAction(PrayerAudioService.ACTION_OPTIONS);
        intent.putExtra(PrayerAudioService.EXTRA_PAYLOAD, call.getData().toString());
        ctx.startService(intent);
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        sendSimpleAction(PrayerAudioService.ACTION_STOP);
        call.resolve();
    }

    @PluginMethod
    public void getState(PluginCall call) {
        try {
            JSObject js = JSObject.fromJSONObject(PrayerAudioService.getSnapshot());
            call.resolve(js);
        } catch (Exception e) {
            call.resolve(new JSObject());
        }
    }

    @PluginMethod
    public void getMediaVolume(PluginCall call) {
        Context ctx = getContext();
        AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
        int current = 0;
        int max = 1;
        if (am != null) {
            current = am.getStreamVolume(AudioManager.STREAM_MUSIC);
            max = Math.max(1, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
        }
        double ratio = (double) current / (double) max;
        JSObject js = new JSObject();
        js.put("current", current);
        js.put("max", max);
        js.put("ratio", ratio);
        js.put("isMuted", current == 0);
        js.put("isLow", ratio <= 0.25);
        call.resolve(js);
    }

    @PluginMethod
    public void openVolumePanel(PluginCall call) {
        Context ctx = getContext();
        AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
        if (am != null) {
            am.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_SAME, AudioManager.FLAG_SHOW_UI);
        }
        call.resolve();
    }

    @PluginMethod
    public void haptic(PluginCall call) {
        String kind = call.getString("kind", "bead");
        Context ctx = getContext();
        Vibrator vibrator = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            VibratorManager vm = (VibratorManager) ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            if (vm != null) vibrator = vm.getDefaultVibrator();
        } else {
            //noinspection deprecation
            vibrator = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
        }
        if (vibrator == null || !vibrator.hasVibrator()) {
            call.resolve();
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                VibrationEffect effect;
                if ("nona".equals(kind)) {
                    effect = VibrationEffect.createWaveform(
                        new long[]{0, 70, 220, 70, 220, 120},
                        new int[]{0, 220, 0, 220, 0, 255},
                        -1
                    );
                } else if ("mystery".equals(kind)) {
                    effect = VibrationEffect.createWaveform(
                        new long[]{0, 28, 70, 42},
                        new int[]{0, 180, 0, 235},
                        -1
                    );
                } else if ("light".equals(kind)) {
                    effect = VibrationEffect.createOneShot(18, 125);
                } else {
                    effect = VibrationEffect.createOneShot(30, 195);
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    VibrationAttributes attrs = new VibrationAttributes.Builder()
                        .setUsage(VibrationAttributes.USAGE_TOUCH)
                        .build();
                    vibrator.vibrate(effect, attrs);
                } else {
                    vibrator.vibrate(effect);
                }
            } else {
                //noinspection deprecation
                vibrator.vibrate("light".equals(kind) ? 18 : 30);
            }
        } catch (Exception ignored) {
        }
        call.resolve();
    }

    private void sendSimpleAction(String action) {
        Context ctx = getContext();
        Intent intent = new Intent(ctx, PrayerAudioService.class);
        intent.setAction(action);
        ctx.startService(intent);
    }
}
