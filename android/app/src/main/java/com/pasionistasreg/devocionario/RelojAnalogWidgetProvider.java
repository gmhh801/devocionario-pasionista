package com.pasionistasreg.devocionario;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.util.TypedValue;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;
import java.util.Locale;

/**
 * Widget nativo circular puro (sin caja rectangular) del Reloj de la Pasión.
 * Dibuja la esfera circular con el mosaico bizantino de la hora actual, bisel dorado,
 * cruz carmesí a las 3:00 (Hora Nona) y píldora superior de la hora; encima rotan las
 * manecillas vivas de <AnalogClock> y, por encima de ellas, se muestra el misterio de la hora
 * con máxima nitidez en la franja inferior interior del reloj.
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

    private static String getMosaicAssetForHour(int hour) {
        if (hour == 19 || hour == 20) return "public/imagenes/reloj/reloj-cena.webp";
        if (hour >= 21 && hour <= 23) return "public/imagenes/reloj/reloj-getsemani.webp";
        if (hour >= 0 && hour <= 5) return "public/imagenes/reloj/reloj-prision.webp";
        if (hour >= 6 && hour <= 10) return "public/imagenes/reloj/reloj-pretorio.webp";
        if (hour >= 11 && hour <= 16) return "public/imagenes/reloj/reloj-calvario.webp";
        return "public/imagenes/reloj/reloj-sepulcro.webp";
    }

    private static Bitmap buildClockFaceBitmap(
        Context context,
        int hour,
        String hourLabel,
        boolean isFriday,
        boolean isFridayNona
    ) {
        final int bmpSize = 384;
        final float size = 480f;
        final float cx = size / 2f;
        final float cy = size / 2f;
        final float outerR = 230f;

        Bitmap bmp = Bitmap.createBitmap(bmpSize, bmpSize, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);
        canvas.scale(bmpSize / size, bmpSize / size);

        // 1. Fondo circular con el mosaico bizantino correspondiente a la hora
        Path clipCircle = new Path();
        clipCircle.addCircle(cx, cy, outerR, Path.Direction.CW);

        canvas.save();
        canvas.clipPath(clipCircle);

        Paint baseBg = new Paint(Paint.ANTI_ALIAS_FLAG);
        baseBg.setColor(0xFF181010);
        canvas.drawCircle(cx, cy, outerR, baseBg);

        try (InputStream is = context.getAssets().open(getMosaicAssetForHour(hour))) {
            Bitmap src = BitmapFactory.decodeStream(is);
            if (src != null) {
                int minDim = Math.min(src.getWidth(), src.getHeight());
                int sx = (src.getWidth() - minDim) / 2;
                int sy = Math.max(0, (src.getHeight() - minDim) / 3);
                Rect srcRect = new Rect(sx, sy, sx + minDim, sy + minDim);
                RectF dstRect = new RectF(cx - outerR, cy - outerR, cx + outerR, cy + outerR);
                Paint imgPaint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
                canvas.drawBitmap(src, srcRect, dstRect, imgPaint);
                src.recycle();
            }
        } catch (Exception ignored) {
        }

        // 2. Velo contemplativo + viñeta radial + sombreado inferior suave
        Paint washPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        washPaint.setColor(0x3D130B0A);
        canvas.drawCircle(cx, cy, outerR, washPaint);

        Paint vignettePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        vignettePaint.setShader(new RadialGradient(
            cx, cy, outerR,
            new int[]{0x100E0808, 0x48100908, 0xB80D0707},
            new float[]{0.38f, 0.74f, 1.0f},
            Shader.TileMode.CLAMP
        ));
        canvas.drawCircle(cx, cy, outerR, vignettePaint);

        Paint lowerScrim = new Paint(Paint.ANTI_ALIAS_FLAG);
        lowerScrim.setShader(new LinearGradient(
            0f, cy + 20f, 0f, cy + outerR,
            new int[]{0x00110908, 0x66120A09, 0xB80F0808},
            new float[]{0.0f, 0.5f, 1.0f},
            Shader.TileMode.CLAMP
        ));
        canvas.drawCircle(cx, cy, outerR, lowerScrim);

        // 3. Etiqueta superior dentro del dial (Hora o Hora Nona)
        String topBadge = isFridayNona
            ? "✝ HORA NONA"
            : (isFriday ? "✝ " + hourLabel : hourLabel);
        Paint badgeTextPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        badgeTextPaint.setTextAlign(Paint.Align.CENTER);
        badgeTextPaint.setTypeface(Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD));
        badgeTextPaint.setTextSize(isFridayNona ? 18f : 19f);
        badgeTextPaint.setColor(isFridayNona ? 0xFFFAF3E6 : 0xFFE5BC63);
        badgeTextPaint.setLetterSpacing(0.08f);

        float badgeW = badgeTextPaint.measureText(topBadge) + 30f;
        float badgeH = 30f;
        float badgeCy = 132f;
        RectF badgeRect = new RectF(cx - badgeW / 2f, badgeCy - badgeH / 2f, cx + badgeW / 2f, badgeCy + badgeH / 2f);
        Paint badgeBgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        badgeBgPaint.setColor(isFridayNona ? 0xCC8B1D1D : 0x99140C0B);
        canvas.drawRoundRect(badgeRect, 15f, 15f, badgeBgPaint);

        Paint badgeStroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        badgeStroke.setStyle(Paint.Style.STROKE);
        badgeStroke.setStrokeWidth(1.6f);
        badgeStroke.setColor(isFridayNona ? 0xCCF0CB78 : 0x7AE5BC63);
        canvas.drawRoundRect(badgeRect, 15f, 15f, badgeStroke);

        Paint.FontMetrics fm = badgeTextPaint.getFontMetrics();
        float badgeBaseline = badgeCy - (fm.ascent + fm.descent) / 2f;
        canvas.drawText(topBadge, cx, badgeBaseline, badgeTextPaint);

        canvas.restore(); // quitar clipCircle antes de dibujar el bisel exterior

        // 4. Bisel doble dorado + 12 marcas horarias + Cruz carmesí de las 3:00 (Hora Nona)
        Paint outerBezel = new Paint(Paint.ANTI_ALIAS_FLAG);
        outerBezel.setStyle(Paint.Style.STROKE);
        outerBezel.setStrokeWidth(5.5f);
        outerBezel.setColor(0xE0D49E35);
        canvas.drawCircle(cx, cy, outerR - 2.5f, outerBezel);

        Paint innerRing = new Paint(Paint.ANTI_ALIAS_FLAG);
        innerRing.setStyle(Paint.Style.STROKE);
        innerRing.setStrokeWidth(1.8f);
        innerRing.setColor(0x55E5BC63);
        canvas.drawCircle(cx, cy, outerR - 14f, innerRing);

        Paint majorTickShadow = new Paint(Paint.ANTI_ALIAS_FLAG);
        majorTickShadow.setStyle(Paint.Style.STROKE);
        majorTickShadow.setStrokeCap(Paint.Cap.ROUND);
        majorTickShadow.setStrokeWidth(8.5f);
        majorTickShadow.setColor(0xAA0C0706);

        Paint majorTick = new Paint(Paint.ANTI_ALIAS_FLAG);
        majorTick.setStyle(Paint.Style.STROKE);
        majorTick.setStrokeCap(Paint.Cap.ROUND);
        majorTick.setStrokeWidth(5.2f);
        majorTick.setColor(0xFFF0CB78);

        Paint minorTick = new Paint(Paint.ANTI_ALIAS_FLAG);
        minorTick.setStyle(Paint.Style.STROKE);
        minorTick.setStrokeCap(Paint.Cap.ROUND);
        minorTick.setStrokeWidth(3.4f);
        minorTick.setColor(0xBCE5BC63);

        for (int i = 0; i < 12; i++) {
            if (i == 3) continue; // a las 3:00 va la Cruz de Hora Nona
            double rad = Math.toRadians(i * 30.0 - 90.0);
            float cos = (float) Math.cos(rad);
            float sin = (float) Math.sin(rad);
            boolean isMajor = (i % 3 == 0);
            float rOuter = outerR - 22f;
            float rInner = isMajor ? (outerR - 44f) : (outerR - 34f);
            float x1 = cx + cos * rOuter;
            float y1 = cy + sin * rOuter;
            float x2 = cx + cos * rInner;
            float y2 = cy + sin * rInner;
            if (isMajor) {
                canvas.drawLine(x1, y1, x2, y2, majorTickShadow);
                canvas.drawLine(x1, y1, x2, y2, majorTick);
            } else {
                canvas.drawLine(x1, y1, x2, y2, minorTick);
            }
        }

        // Cruz de Hora Nona a las 3:00
        float crossX = cx + (outerR - 33f);
        float crossY = cy;
        Paint crossShadow = new Paint(Paint.ANTI_ALIAS_FLAG);
        crossShadow.setStyle(Paint.Style.STROKE);
        crossShadow.setStrokeCap(Paint.Cap.ROUND);
        crossShadow.setStrokeWidth(8.5f);
        crossShadow.setColor(0xBB0C0706);

        Paint crossPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        crossPaint.setStyle(Paint.Style.STROKE);
        crossPaint.setStrokeCap(Paint.Cap.ROUND);
        crossPaint.setStrokeWidth(5.2f);
        crossPaint.setColor(0xFFE56458);

        canvas.drawLine(crossX, crossY - 15f, crossX, crossY + 17f, crossShadow);
        canvas.drawLine(crossX - 11f, crossY - 4f, crossX + 11f, crossY - 4f, crossShadow);
        canvas.drawLine(crossX, crossY - 15f, crossX, crossY + 17f, crossPaint);
        canvas.drawLine(crossX - 11f, crossY - 4f, crossX + 11f, crossY - 4f, crossPaint);

        return bmp;
    }

    private static void updateWidgets(Context context, AppWidgetManager mgr, int[] ids) {
        Calendar now = Calendar.getInstance();
        int hour = now.get(Calendar.HOUR_OF_DAY);
        boolean isFriday = now.get(Calendar.DAY_OF_WEEK) == Calendar.FRIDAY;
        boolean isFridayNona = isFriday && hour == 15;

        String hourLabel = String.format(Locale.US, "%02d:00", hour);
        String mystery = "Contempla la Pasión del Señor.";
        try (InputStream is = context.getAssets().open("public/contenido/reloj-pasion.json");
             BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);

            JSONObject json = new JSONObject(sb.toString());
            JSONArray horas = json.optJSONArray("horas");
            if (horas != null) {
                for (int i = 0; i < horas.length(); i++) {
                    JSONObject item = horas.getJSONObject(i);
                    if (item.optInt("hora", -1) == hour) {
                        hourLabel = item.optString("etiqueta", hourLabel);
                        mystery = item.optString("texto", mystery);
                        break;
                    }
                }
            }
        } catch (Exception ignored) {
        }

        Bitmap faceBmp = buildClockFaceBitmap(context, hour, hourLabel, isFriday, isFridayNona);
        int len = mystery != null ? mystery.length() : 0;
        float textSizeSp = len <= 28 ? 11.5f : (len <= 52 ? 10.2f : 9.2f);

        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setData(Uri.parse("devocionario://reloj/" + hour));
        openIntent.putExtra(RelojWidgetProvider.EXTRA_ROUTE, "#reloj");
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPending = PendingIntent.getActivity(context, 7201, openIntent, piFlags);

        for (int appWidgetId : ids) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_reloj_analog);
            views.setImageViewBitmap(R.id.widget_analog_face, faceBmp);
            views.setTextViewText(R.id.widget_analog_mystery, mystery);
            views.setTextViewTextSize(R.id.widget_analog_mystery, TypedValue.COMPLEX_UNIT_SP, textSizeSp);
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
