package com.pasionistasreg.devocionario;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.Rect;
import android.graphics.RectF;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;

/**
 * Widget nativo "Portada del día" (4x2 redimensionable).
 * Replica la tarjeta dinámica del encabezado de Inicio:
 *  1) Fiesta pasionista de hoy (santos-pasionistas.json) -> abre #santos/<id>
 *  2) Diario Espiritual de San Pablo de la Cruz (23 nov – 1 ene, diario-espiritual.json) -> abre #diario/<id>
 *  3) Carta / Sentencia del día de San Pablo de la Cruz (citas-san-pablo.json) -> abre #cita/<id>
 * Se mantiene el nombre de clase RelojWidgetProvider para actualizar de forma transparente
 * cualquier widget 4x2 ya colocado en la pantalla de inicio del usuario.
 */
public class RelojWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_WIDGET_TICK = "com.pasionistasreg.devocionario.WIDGET_RELOJ_TICK";
    public static final String ACTION_WIDGET_CYCLE = "com.pasionistasreg.devocionario.WIDGET_PORTADA_CYCLE";
    public static final String EXTRA_ROUTE = "extra_route";

    private static final String PREFS_NAME = "dp_portada_widget_prefs";
    private static final String KEY_DATE = "date_key";
    private static final String KEY_SLIDE_OFFSET = "slide_offset";
    private static final String KEY_QUOTE_OFFSET = "quote_offset";

    private static final class CoverSlide {
        final String kind; // "saint" | "diario" | "quote"
        final String kicker;
        final String pill;
        final String title;
        final String quote;
        final String footer;
        final String route;
        final String portraitAssetPath;

        CoverSlide(String kind, String kicker, String pill, String title, String quote,
                   String footer, String route, String portraitAssetPath) {
            this.kind = kind;
            this.kicker = kicker;
            this.pill = pill;
            this.title = title;
            this.quote = quote;
            this.footer = footer;
            this.route = route;
            this.portraitAssetPath = portraitAssetPath;
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        updateWidgets(context, appWidgetManager, appWidgetIds);
        scheduleNextMidnightTick(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        updateWidgets(context, appWidgetManager, new int[]{appWidgetId});
    }

    @Override
    public void onEnabled(Context context) {
        super.onEnabled(context);
        scheduleNextMidnightTick(context);
    }

    @Override
    public void onDisabled(Context context) {
        super.onDisabled(context);
        cancelMidnightTick(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null) return;
        String action = intent.getAction();
        if (ACTION_WIDGET_CYCLE.equals(action)) {
            advanceCycleOffset(context);
            refreshAll(context);
        } else if (ACTION_WIDGET_TICK.equals(action)
            || Intent.ACTION_DATE_CHANGED.equals(action)
            || Intent.ACTION_BOOT_COMPLETED.equals(action)
            || Intent.ACTION_TIME_CHANGED.equals(action)
            || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            refreshAll(context);
        }
    }

    public static void refreshAll(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        ComponentName cn = new ComponentName(context, RelojWidgetProvider.class);
        int[] ids = mgr.getAppWidgetIds(cn);
        if (ids != null && ids.length > 0) {
            updateWidgets(context, mgr, ids);
            scheduleNextMidnightTick(context);
        }
    }

    private static String getTodayKey(Calendar cal) {
        return String.format(Locale.US, "%04d-%02d-%02d",
            cal.get(Calendar.YEAR),
            cal.get(Calendar.MONTH) + 1,
            cal.get(Calendar.DAY_OF_MONTH));
    }

    private static void ensurePrefsDate(SharedPreferences prefs, String todayKey) {
        String savedDate = prefs.getString(KEY_DATE, "");
        if (!todayKey.equals(savedDate)) {
            prefs.edit()
                .putString(KEY_DATE, todayKey)
                .putInt(KEY_SLIDE_OFFSET, 0)
                .putInt(KEY_QUOTE_OFFSET, 0)
                .apply();
        }
    }

    private static void advanceCycleOffset(Context context) {
        Calendar now = Calendar.getInstance();
        String todayKey = getTodayKey(now);
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        ensurePrefsDate(prefs, todayKey);

        List<CoverSlide> specialSlides = buildSpecialSlides(context, now);
        if (specialSlides.size() > 1) {
            int next = (prefs.getInt(KEY_SLIDE_OFFSET, 0) + 1) % specialSlides.size();
            prefs.edit().putInt(KEY_SLIDE_OFFSET, next).apply();
        } else if (specialSlides.isEmpty()) {
            int next = prefs.getInt(KEY_QUOTE_OFFSET, 0) + 1;
            prefs.edit().putInt(KEY_QUOTE_OFFSET, next).apply();
        }
    }

    private static String readAssetText(Context context, String assetPath) {
        try (InputStream is = context.getAssets().open(assetPath);
             BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            return sb.toString();
        } catch (Exception ignored) {
            return null;
        }
    }

    private static List<CoverSlide> buildSpecialSlides(Context context, Calendar now) {
        List<CoverSlide> slides = new ArrayList<>();
        int month = now.get(Calendar.MONTH) + 1;
        int day = now.get(Calendar.DAY_OF_MONTH);
        String mmdd = String.format(Locale.US, "%02d-%02d", month, day);

        // 1. Fiesta de hoy (santos-pasionistas.json)
        try {
            String raw = readAssetText(context, "public/contenido/santos-pasionistas.json");
            if (raw != null) {
                JSONObject json = new JSONObject(raw);
                JSONArray santos = json.optJSONArray("santos");
                if (santos != null) {
                    for (int i = 0; i < santos.length(); i++) {
                        JSONObject s = santos.getJSONObject(i);
                        if (s.optInt("mes", -1) != month) continue;
                        JSONArray dias = s.optJSONArray("dias");
                        boolean match = false;
                        if (dias != null) {
                            for (int j = 0; j < dias.length(); j++) {
                                if (dias.optInt(j, -1) == day) {
                                    match = true;
                                    break;
                                }
                            }
                        }
                        if (match) {
                            String id = s.optString("id", "");
                            String nombre = s.optString("nombre", "Fiesta pasionista");
                            String categoria = s.optString("categoria", "Santo");
                            String frase = s.optString("frase", "");
                            String fechaEtiqueta = s.optString("fechaEtiqueta", "Hoy");
                            int parenIdx = fechaEtiqueta.indexOf('(');
                            String fechaCorta = (parenIdx > 0 ? fechaEtiqueta.substring(0, parenIdx) : fechaEtiqueta).trim();
                            String imagen = s.optString("imagen", "");
                            String assetImg = "";
                            if (imagen.startsWith("./")) {
                                assetImg = "public/" + imagen.substring(2);
                            } else if (!imagen.isEmpty()) {
                                assetImg = "public/" + imagen;
                            }
                            slides.add(new CoverSlide(
                                "saint",
                                "✝ FIESTA DE HOY · " + categoria.toUpperCase(Locale.ROOT) + " PASIONISTA",
                                "Hoy",
                                nombre,
                                frase,
                                fechaCorta + " · Vida y oración →",
                                "#santos/" + id,
                                assetImg
                            ));
                            break;
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }

        // 2. Diario Espiritual de San Pablo de la Cruz (23 nov – 1 ene)
        try {
            String raw = readAssetText(context, "public/contenido/diario-espiritual.json");
            if (raw != null) {
                JSONObject json = new JSONObject(raw);
                JSONArray entradas = json.optJSONArray("entradas");
                if (entradas != null) {
                    for (int i = 0; i < entradas.length(); i++) {
                        JSONObject e = entradas.getJSONObject(i);
                        JSONArray fechasMatch = e.optJSONArray("fechasMatch");
                        boolean match = false;
                        if (fechasMatch != null) {
                            for (int j = 0; j < fechasMatch.length(); j++) {
                                if (mmdd.equals(fechasMatch.optString(j, ""))) {
                                    match = true;
                                    break;
                                }
                            }
                        }
                        if (match) {
                            String id = e.optString("id", "");
                            String diasRetiro = e.optString("diasRetiro", "Retiro");
                            String fechaCorta = e.optString("fechaCorta", "");
                            String titulo = e.optString("titulo", "Diario Espiritual");
                            String frase = e.optString("fraseDestacada", "");
                            String yearTag = id.startsWith("01-") ? "1721" : "1720";
                            slides.add(new CoverSlide(
                                "diario",
                                "❦ DIARIO ESPIRITUAL · " + diasRetiro.toUpperCase(Locale.ROOT),
                                fechaCorta + ", " + yearTag,
                                titulo,
                                frase,
                                "San Pablo de la Cruz · Leer y escuchar →",
                                "#diario/" + id,
                                ""
                            ));
                            break;
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }

        return slides;
    }

    private static CoverSlide buildQuoteSlide(Context context, Calendar now, int quoteOffset) {
        try {
            String raw = readAssetText(context, "public/contenido/citas-san-pablo.json");
            if (raw != null) {
                JSONObject json = new JSONObject(raw);
                JSONArray citas = json.optJSONArray("citas");
                if (citas != null) {
                    List<JSONObject> portada = new ArrayList<>();
                    for (int i = 0; i < citas.length(); i++) {
                        JSONObject c = citas.getJSONObject(i);
                        if (!c.optBoolean("soloExplorar", false)) {
                            portada.add(c);
                        }
                    }
                    if (!portada.isEmpty()) {
                        int dayOfYear = now.get(Calendar.DAY_OF_YEAR);
                        int idx = Math.floorMod(dayOfYear + quoteOffset, portada.size());
                        JSONObject c = portada.get(idx);
                        String id = c.optString("id", "");
                        String texto = c.optString("texto", "");
                        String categoria = c.optString("categoria", "Cartas");
                        return new CoverSlide(
                            "quote",
                            "CARTA DE SAN PABLO DE LA CRUZ",
                            categoria,
                            "",
                            "«" + texto + "»",
                            "San Pablo de la Cruz · Leer carta →",
                            "#cita/" + id,
                            ""
                        );
                    }
                }
            }
        } catch (Exception ignored) {
        }

        return new CoverSlide(
            "quote",
            "DEVOCIONARIO PASIONISTA",
            "Memoria",
            "",
            "«La Pasión de nuestro Señor Jesucristo esté siempre en nuestros corazones.»",
            "San Pablo de la Cruz",
            "#inicio",
            ""
        );
    }

    private static Bitmap loadRoundedPortrait(Context context, String assetPath) {
        if (assetPath == null || assetPath.isEmpty()) return null;
        try (InputStream is = context.getAssets().open(assetPath)) {
            Bitmap src = BitmapFactory.decodeStream(is);
            if (src == null) return null;

            int targetW = 132;
            int targetH = 168;
            float srcRatio = (float) src.getWidth() / Math.max(1, src.getHeight());
            float dstRatio = (float) targetW / targetH;
            int cropW = src.getWidth();
            int cropH = src.getHeight();
            int cropX = 0;
            int cropY = 0;
            if (srcRatio > dstRatio) {
                cropW = Math.round(src.getHeight() * dstRatio);
                cropX = (src.getWidth() - cropW) / 2;
            } else {
                cropH = Math.round(src.getWidth() / dstRatio);
                cropY = Math.max(0, (src.getHeight() - cropH) / 5);
            }

            Bitmap out = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(out);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
            RectF rectF = new RectF(2f, 2f, targetW - 2f, targetH - 2f);
            float radius = 20f;

            canvas.drawRoundRect(rectF, radius, radius, paint);
            paint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));
            canvas.drawBitmap(src, new Rect(cropX, cropY, cropX + cropW, cropY + cropH), rectF, paint);
            src.recycle();

            Paint borderPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            borderPaint.setStyle(Paint.Style.STROKE);
            borderPaint.setStrokeWidth(3f);
            borderPaint.setColor(0xB8E5BC63);
            canvas.drawRoundRect(rectF, radius, radius, borderPaint);
            return out;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static void updateWidgets(Context context, AppWidgetManager mgr, int[] ids) {
        Calendar now = Calendar.getInstance();
        String todayKey = getTodayKey(now);
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        ensurePrefsDate(prefs, todayKey);

        List<CoverSlide> specialSlides = buildSpecialSlides(context, now);
        CoverSlide active;
        if (!specialSlides.isEmpty()) {
            int slideIdx = Math.floorMod(prefs.getInt(KEY_SLIDE_OFFSET, 0), specialSlides.size());
            active = specialSlides.get(slideIdx);
        } else {
            int quoteOffset = prefs.getInt(KEY_QUOTE_OFFSET, 0);
            active = buildQuoteSlide(context, now, quoteOffset);
        }

        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setData(Uri.parse("devocionario://portada/" + Uri.encode(active.route)));
        openIntent.putExtra(EXTRA_ROUTE, active.route);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPending = PendingIntent.getActivity(context, 7101, openIntent, piFlags);

        Intent cycleIntent = new Intent(context, RelojWidgetProvider.class);
        cycleIntent.setAction(ACTION_WIDGET_CYCLE);
        PendingIntent cyclePending = PendingIntent.getBroadcast(context, 7102, cycleIntent, piFlags);

        int bgRes = R.drawable.widget_reloj_bg;
        if ("diario".equals(active.kind)) {
            bgRes = R.drawable.widget_portada_diario_bg;
        } else if ("saint".equals(active.kind)) {
            bgRes = R.drawable.widget_portada_saint_bg;
        }

        Bitmap saintBitmap = "saint".equals(active.kind)
            ? loadRoundedPortrait(context, active.portraitAssetPath)
            : null;

        for (int appWidgetId : ids) {
            Bundle opts = mgr.getAppWidgetOptions(appWidgetId);
            int minHeight = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 140) : 140;
            boolean isCompact = minHeight > 0 && minHeight < 115;

            RemoteViews views = new RemoteViews(
                context.getPackageName(),
                isCompact ? R.layout.widget_portada_compact : R.layout.widget_reloj
            );
            views.setInt(R.id.widget_root, "setBackgroundResource", bgRes);

            if (isCompact) {
                String compactKicker = active.pill != null && !active.pill.isEmpty()
                    ? active.kicker + " · " + active.pill
                    : active.kicker;
                String compactText = ("saint".equals(active.kind) && active.title != null && !active.title.isEmpty())
                    ? active.title + " — " + active.quote
                    : active.quote;
                views.setTextViewText(R.id.widget_kicker, compactKicker);
                views.setTextViewText(R.id.widget_mystery, compactText);
            } else {
                views.setTextViewText(R.id.widget_kicker, active.kicker);
                views.setTextViewText(R.id.widget_hour_pill, active.pill);

                if (active.title != null && !active.title.isEmpty()) {
                    views.setViewVisibility(R.id.widget_title, View.VISIBLE);
                    views.setTextViewText(R.id.widget_title, active.title);
                } else {
                    views.setViewVisibility(R.id.widget_title, View.GONE);
                }

                views.setTextViewText(R.id.widget_mystery, active.quote);
                views.setTextViewTextSize(
                    R.id.widget_mystery,
                    TypedValue.COMPLEX_UNIT_SP,
                    "quote".equals(active.kind) ? 15.2f : 13.8f
                );
                views.setTextViewText(R.id.widget_jaculatoria, active.footer);
            }

            if (saintBitmap != null) {
                views.setImageViewBitmap(R.id.widget_visual, saintBitmap);
            } else {
                views.setImageViewResource(R.id.widget_visual, R.drawable.splash_emblem);
            }

            views.setOnClickPendingIntent(R.id.widget_root, openPending);
            views.setOnClickPendingIntent(R.id.widget_refresh_btn, cyclePending);
            mgr.updateAppWidget(appWidgetId, views);
        }
    }

    private static PendingIntent getTickPendingIntent(Context context) {
        Intent intent = new Intent(context, RelojWidgetProvider.class);
        intent.setAction(ACTION_WIDGET_TICK);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(context, 7103, intent, flags);
    }

    private static void scheduleNextMidnightTick(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Calendar next = Calendar.getInstance();
        next.add(Calendar.DAY_OF_MONTH, 1);
        next.set(Calendar.HOUR_OF_DAY, 0);
        next.set(Calendar.MINUTE, 0);
        next.set(Calendar.SECOND, 5);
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

    private static void cancelMidnightTick(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        am.cancel(getTickPendingIntent(context));
    }
}
