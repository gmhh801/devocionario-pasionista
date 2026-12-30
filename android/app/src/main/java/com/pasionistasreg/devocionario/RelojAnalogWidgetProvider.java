package com.pasionistasreg.devocionario;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;

/**
 * Widget nativo cuadrado (2x2) con esfera analógica en vivo (<AnalogClock>)
 * y el misterio de la hora actual del Reloj de la Pasión.
 */
public class RelojAnalogWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_ANALOG_TICK = "com.pasionistasreg.devocionario.WIDGET_ANALOG_TICK";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        updateWidgets(context, appWidgetManager, appWidgetIds);
        scheduleNextHourTick(context);
    }

    @Override
    public void onEnabled(Context context) {
        super.onEnabled(context);
        scheduleNextHourTick(context);
    }

    @Override
    public void onDisabled(Context context) {
        super.onDisabled(context);
        cancelHourTick(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null) return;
        String action = intent.getAction();
        if (ACTION_ANALOG_TICK.equals(action)
            || Intent.ACTION_BOOT_COMPLETED.equals(action)
            || Intent.ACTION_TIME_CHANGED.equals(action)
            || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            refreshAll(context);
        }
    }

    public static void refreshAll(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        ComponentName cn = new ComponentName(context, RelojAnalogWidgetProvider.class);
        int[] ids = mgr.getAppWidgetIds(cn);
        if (ids != null && ids.length > 0) {
            updateWidgets(context, mgr, ids);
            scheduleNextHourTick(context);
        }
    }

    private static void updateWidgets(Context context, AppWidgetManager mgr, int[] ids) {
        Calendar now = Calendar.getInstance();
        int hour = now.get(Calendar.HOUR_OF_DAY);
        boolean isFriday = now.get(Calendar.DAY_OF_WEEK) == Calendar.FRIDAY;
        boolean isFridayNona = isFriday && hour == 15;

        String mystery = "Contempla la Pasión del Señor.";
        try {
            InputStream is = context.getAssets().open("public/contenido/reloj-pasion.json");
            BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            br.close();

            JSONObject json = new JSONObject(sb.toString());
            JSONArray horas = json.optJSONArray("horas");
            if (horas != null) {
                for (int i = 0; i < horas.length(); i++) {
                    JSONObject item = horas.getJSONObject(i);
                    if (item.optInt("hora", -1) == hour) {
                        mystery = item.optString("texto", mystery);
                        break;
                    }
                }
            }
        } catch (Exception ignored) {
        }

        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.putExtra(RelojWidgetProvider.EXTRA_ROUTE, "#reloj");
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPending = PendingIntent.getActivity(context, 7201, openIntent, piFlags);

        for (int appWidgetId : ids) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_reloj_analog);
            views.setTextViewText(R.id.widget_analog_mystery, mystery);
            views.setViewVisibility(R.id.widget_analog_caption, isFridayNona ? View.VISIBLE : View.GONE);
            views.setOnClickPendingIntent(R.id.widget_analog_root, openPending);
            mgr.updateAppWidget(appWidgetId, views);
        }
    }

    private static PendingIntent getTickPendingIntent(Context context) {
        Intent intent = new Intent(context, RelojAnalogWidgetProvider.class);
        intent.setAction(ACTION_ANALOG_TICK);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(context, 7203, intent, flags);
    }

    private static void scheduleNextHourTick(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Calendar next = Calendar.getInstance();
        next.add(Calendar.HOUR_OF_DAY, 1);
        next.set(Calendar.MINUTE, 0);
        next.set(Calendar.SECOND, 3);
        next.set(Calendar.MILLISECOND, 0);

        PendingIntent pi = getTickPendingIntent(context);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC, next.getTimeInMillis(), pi);
            } else {
                am.set(AlarmManager.RTC, next.getTimeInMillis(), pi);
            }
        } catch (Exception ignored) {
        }
    }

    private static void cancelHourTick(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        am.cancel(getTickPendingIntent(context));
    }
}
