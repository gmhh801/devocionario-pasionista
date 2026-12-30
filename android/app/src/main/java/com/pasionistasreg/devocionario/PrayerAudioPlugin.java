package com.pasionistasreg.devocionario;

import android.content.Context;
import android.content.Intent;
import android.os.Build;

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

    private void sendSimpleAction(String action) {
        Context ctx = getContext();
        Intent intent = new Intent(ctx, PrayerAudioService.class);
        intent.setAction(action);
        ctx.startService(intent);
    }
}
