package com.pasionistasreg.devocionario;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.content.res.AssetFileDescriptor;
import android.database.ContentObserver;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.PlaybackParams;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.Settings;

import androidx.annotation.Nullable;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Servicio nativo en primer plano con MediaPlayer + MediaSession para reproducir
 * las oraciones neuronales y fondos sonoros del Devocionario Pasionista sin cortes
 * al bloquear la pantalla o cambiar de aplicación.
 */
public class PrayerAudioService extends Service {
    public static final String CHANNEL_ID = "devocionario_audio_playback";
    public static final int NOTIFICATION_ID = 4201;

    public static final String ACTION_PLAY_QUEUE = "com.pasionistasreg.devocionario.PLAY_QUEUE";
    public static final String ACTION_TOGGLE = "com.pasionistasreg.devocionario.TOGGLE";
    public static final String ACTION_NEXT = "com.pasionistasreg.devocionario.NEXT";
    public static final String ACTION_PREV = "com.pasionistasreg.devocionario.PREV";
    public static final String ACTION_STOP = "com.pasionistasreg.devocionario.STOP";
    public static final String ACTION_OPTIONS = "com.pasionistasreg.devocionario.OPTIONS";

    public static final String EXTRA_PAYLOAD = "payload";

    public static class StepItem {
        public String label;
        public List<String> files = new ArrayList<>();
        public int pauseMs = 600;
        public boolean chimeAfter = false;
        public String hapticKind = "";
    }

    private static volatile PrayerAudioService instance;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock wakeLock;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private MediaSession mediaSession;
    private Bitmap largeIcon;

    private MediaPlayer voicePlayer;
    private MediaPlayer ambientPlayer;
    private MediaPlayer chimePlayer;

    private String sessionTitle = "Devocionario Pasionista";
    private final List<StepItem> steps = new ArrayList<>();
    private int stepIdx = 0;
    private int fileIdx = 0;
    private boolean active = false;
    private boolean playing = false;
    private boolean completed = false;
    private boolean pausedByMute = false;
    private float rate = 1.0f;
    private boolean chimeEnabled = true;
    private boolean hapticsEnabled = true;
    private String ambientMode = "none";

    private ContentObserver volumeObserver;
    private Runnable pendingRunnable;
    private Runnable autoStopRunnable;

    private final AudioManager.OnAudioFocusChangeListener focusListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
            pausePlayback();
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            pausePlayback();
        }
    };

    public static boolean isRunning() {
        return instance != null && instance.active;
    }

    public static JSONObject getSnapshot() {
        JSONObject obj = new JSONObject();
        try {
            PrayerAudioService s = instance;
            if (s == null || !s.active) {
                obj.put("active", false);
                obj.put("playing", false);
                obj.put("completed", false);
                obj.put("pausedByMute", false);
                obj.put("stepIdx", 0);
                obj.put("fileIdx", 0);
                obj.put("totalSteps", 0);
                obj.put("label", "");
                obj.put("title", "");
                obj.put("positionMs", 0);
                obj.put("durationMs", 0);
                return obj;
            }
            obj.put("active", true);
            obj.put("playing", s.playing);
            obj.put("completed", s.completed);
            obj.put("pausedByMute", s.pausedByMute);
            obj.put("stepIdx", s.stepIdx);
            obj.put("fileIdx", s.fileIdx);
            obj.put("totalSteps", s.steps.size());
            obj.put("title", s.sessionTitle);
            String lbl = (s.stepIdx >= 0 && s.stepIdx < s.steps.size()) ? s.steps.get(s.stepIdx).label : s.sessionTitle;
            obj.put("label", lbl);
            int pos = 0;
            int dur = 0;
            try {
                if (s.voicePlayer != null) {
                    pos = s.voicePlayer.getCurrentPosition();
                    dur = s.voicePlayer.getDuration();
                }
            } catch (Exception ignored) {
            }
            obj.put("positionMs", pos);
            obj.put("durationMs", dur);
        } catch (Exception ignored) {
        }
        return obj;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        largeIcon = BitmapFactory.decodeResource(getResources(), R.mipmap.ic_launcher);
        createChannel();
        initMediaSession();
        registerVolumeObserver();
    }

    private void registerVolumeObserver() {
        if (volumeObserver != null) return;
        volumeObserver = new ContentObserver(mainHandler) {
            @Override
            public void onChange(boolean selfChange) {
                super.onChange(selfChange);
                if (audioManager == null || !active) return;
                int vol = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC);
                if (vol == 0 && playing) {
                    pausePlayback(true);
                }
            }
        };
        try {
            getContentResolver().registerContentObserver(Settings.System.CONTENT_URI, true, volumeObserver);
        } catch (Exception ignored) {
        }
    }

    private void unregisterVolumeObserver() {
        if (volumeObserver != null) {
            try {
                getContentResolver().unregisterContentObserver(volumeObserver);
            } catch (Exception ignored) {
            }
            volumeObserver = null;
        }
    }

    private void initMediaSession() {
        mediaSession = new MediaSession(this, "DevocionarioPasionistaMedia");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                resumePlayback();
            }

            @Override
            public void onPause() {
                pausePlayback();
            }

            @Override
            public void onSkipToNext() {
                skipNext();
            }

            @Override
            public void onSkipToPrevious() {
                skipPrev();
            }

            @Override
            public void onStop() {
                stopAllAndFinish(true);
            }
        });
        mediaSession.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            return START_NOT_STICKY;
        }
        String action = intent.getAction();
        if (ACTION_PLAY_QUEUE.equals(action)) {
            handlePlayQueue(intent.getStringExtra(EXTRA_PAYLOAD));
        } else if (ACTION_TOGGLE.equals(action)) {
            if (playing) pausePlayback();
            else resumePlayback();
        } else if (ACTION_NEXT.equals(action)) {
            skipNext();
        } else if (ACTION_PREV.equals(action)) {
            skipPrev();
        } else if (ACTION_OPTIONS.equals(action)) {
            handleOptions(intent.getStringExtra(EXTRA_PAYLOAD));
        } else if (ACTION_STOP.equals(action)) {
            stopAllAndFinish(true);
        }
        return START_NOT_STICKY;
    }

    private void handlePlayQueue(String payloadStr) {
        cancelTimers();
        releaseVoicePlayer();
        if (payloadStr == null || payloadStr.isEmpty()) {
            stopAllAndFinish(false);
            return;
        }
        try {
            JSONObject payload = new JSONObject(payloadStr);
            sessionTitle = payload.optString("title", "Devocionario Pasionista");
            rate = (float) payload.optDouble("rate", 1.0);
            chimeEnabled = payload.optBoolean("chime", true);
            hapticsEnabled = payload.optBoolean("haptics", true);
            ambientMode = payload.optString("ambient", "none");
            int startIdx = payload.optInt("startIndex", 0);
            boolean startPaused = payload.optBoolean("startPaused", false);

            steps.clear();
            JSONArray arr = payload.optJSONArray("steps");
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject so = arr.getJSONObject(i);
                    StepItem item = new StepItem();
                    item.label = so.optString("label", sessionTitle);
                    item.pauseMs = Math.max(0, so.optInt("pauseMs", 600));
                    item.chimeAfter = so.optBoolean("chimeAfter", false);
                    item.hapticKind = so.optString("hapticKind", "");
                    JSONArray farr = so.optJSONArray("files");
                    if (farr != null) {
                        for (int j = 0; j < farr.length(); j++) {
                            String rawPath = farr.optString(j, "");
                            if (!rawPath.isEmpty()) {
                                item.files.add(normalizeAssetPath(rawPath));
                            }
                        }
                    }
                    steps.add(item);
                }
            }

            if (steps.isEmpty()) {
                stopAllAndFinish(false);
                return;
            }

            int curVol = audioManager != null ? audioManager.getStreamVolume(AudioManager.STREAM_MUSIC) : 1;
            boolean muted = (curVol == 0);

            stepIdx = Math.max(0, Math.min(startIdx, steps.size() - 1));
            fileIdx = 0;
            active = true;
            completed = false;

            if (startPaused || muted) {
                playing = false;
                pausedByMute = muted;
                startForegroundWithNotification();
                updateMediaSessionAndNotification();
                emitState();
            } else {
                playing = true;
                pausedByMute = false;
                acquireWakeLock();
                requestAudioFocus();
                startForegroundWithNotification();
                syncAmbientPlayer();
                playCurrentStep();
            }
        } catch (Exception e) {
            stopAllAndFinish(true);
        }
    }

    private void handleOptions(String payloadStr) {
        if (payloadStr == null || payloadStr.isEmpty()) return;
        try {
            JSONObject obj = new JSONObject(payloadStr);
            if (obj.has("rate")) {
                rate = (float) obj.optDouble("rate", 1.0);
                applyRateToVoicePlayer();
            }
            if (obj.has("chime")) {
                chimeEnabled = obj.optBoolean("chime", true);
            }
            if (obj.has("haptics")) {
                hapticsEnabled = obj.optBoolean("haptics", true);
            }
            if (obj.has("ambient")) {
                ambientMode = obj.optString("ambient", "none");
                syncAmbientPlayer();
            }
        } catch (Exception ignored) {
        }
    }

    private String normalizeAssetPath(String raw) {
        String s = raw.trim();
        while (s.startsWith("./")) s = s.substring(2);
        while (s.startsWith("/")) s = s.substring(1);
        return "public/" + s;
    }

    private void playCurrentStep() {
        cancelTimers();
        releaseVoicePlayer();
        if (!active || stepIdx < 0 || stepIdx >= steps.size()) {
            finishQueueSerenely();
            return;
        }
        completed = false;
        playing = true;
        fileIdx = 0;
        updateMediaSessionAndNotification();
        emitState();
        playCurrentFile();
    }

    private void playCurrentFile() {
        if (!active || !playing) return;
        if (stepIdx < 0 || stepIdx >= steps.size()) {
            finishQueueSerenely();
            return;
        }
        StepItem step = steps.get(stepIdx);
        if (fileIdx >= step.files.size()) {
            onStepFilesFinished(step);
            return;
        }

        String assetPath = step.files.get(fileIdx);
        releaseVoicePlayer();
        try {
            AssetFileDescriptor afd = getAssets().openFd(assetPath);
            MediaPlayer mp = new MediaPlayer();
            mp.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build());
            mp.setWakeMode(getApplicationContext(), PowerManager.PARTIAL_WAKE_LOCK);
            mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            afd.close();

            mp.setOnCompletionListener(player -> {
                if (!active || !playing) return;
                fileIdx += 1;
                if (fileIdx < step.files.size()) {
                    scheduleDelayed(320, this::playCurrentFile);
                } else {
                    onStepFilesFinished(step);
                }
            });

            mp.setOnErrorListener((player, what, extra) -> {
                if (!active) return true;
                fileIdx += 1;
                scheduleDelayed(200, this::playCurrentFile);
                return true;
            });

            mp.prepare();
            voicePlayer = mp;
            applyRateToVoicePlayer();
            mp.start();
            emitState();
        } catch (Exception e) {
            fileIdx += 1;
            scheduleDelayed(180, this::playCurrentFile);
        }
    }

    private void applyRateToVoicePlayer() {
        if (voicePlayer == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                float safeRate = Math.max(0.75f, Math.min(1.5f, rate));
                PlaybackParams params = voicePlayer.getPlaybackParams();
                params.setSpeed(safeRate);
                voicePlayer.setPlaybackParams(params);
            } catch (Exception ignored) {
            }
        }
    }

    private void onStepFilesFinished(StepItem step) {
        if (!active || !playing) return;
        if (hapticsEnabled && step.hapticKind != null && !step.hapticKind.isEmpty()) {
            triggerNativeHaptic(step.hapticKind);
        }
        int waitMs = step.pauseMs;
        if (chimeEnabled && step.chimeAfter) {
            playNativeChime();
            waitMs = Math.max(waitMs, 1100);
        }
        int nextIdx = stepIdx + 1;
        if (nextIdx >= steps.size()) {
            scheduleDelayed(Math.min(waitMs, 900), this::finishQueueSerenely);
        } else {
            scheduleDelayed(waitMs, () -> {
                if (!active || !playing) return;
                stepIdx = nextIdx;
                playCurrentStep();
            });
        }
    }

    private void finishQueueSerenely() {
        cancelTimers();
        releaseVoicePlayer();
        releaseAmbientPlayer();
        playing = false;
        completed = true;
        updateMediaSessionAndNotification();
        emitState();
        autoStopRunnable = () -> stopAllAndFinish(true);
        mainHandler.postDelayed(autoStopRunnable, 5000);
    }

    private void pausePlayback() {
        pausePlayback(false);
    }

    private void pausePlayback(boolean byMute) {
        if (!active || !playing) return;
        cancelTimers();
        playing = false;
        pausedByMute = byMute;
        try {
            if (voicePlayer != null && voicePlayer.isPlaying()) {
                voicePlayer.pause();
            }
        } catch (Exception ignored) {
        }
        try {
            if (ambientPlayer != null && ambientPlayer.isPlaying()) {
                ambientPlayer.pause();
            }
        } catch (Exception ignored) {
        }
        updateMediaSessionAndNotification();
        emitState();
    }

    private void resumePlayback() {
        if (!active) return;
        pausedByMute = false;
        if (completed) {
            stepIdx = 0;
            playCurrentStep();
            return;
        }
        if (playing) return;
        playing = true;
        acquireWakeLock();
        requestAudioFocus();
        syncAmbientPlayer();
        try {
            if (voicePlayer != null) {
                applyRateToVoicePlayer();
                voicePlayer.start();
                updateMediaSessionAndNotification();
                emitState();
                return;
            }
        } catch (Exception ignored) {
        }
        playCurrentStep();
    }

    private void skipNext() {
        if (!active) return;
        cancelTimers();
        if (stepIdx + 1 < steps.size()) {
            stepIdx += 1;
            playCurrentStep();
        } else {
            finishQueueSerenely();
        }
    }

    private void skipPrev() {
        if (!active) return;
        cancelTimers();
        if (stepIdx > 0) {
            stepIdx -= 1;
        }
        playCurrentStep();
    }

    private void stopAllAndFinish(boolean notifyJs) {
        cancelTimers();
        active = false;
        playing = false;
        completed = false;
        pausedByMute = false;
        releaseVoicePlayer();
        releaseAmbientPlayer();
        releaseChimePlayer();
        releaseWakeLock();
        abandonAudioFocus();
        if (mediaSession != null) {
            mediaSession.setPlaybackState(new PlaybackState.Builder()
                .setState(PlaybackState.STATE_STOPPED, 0, 1.0f)
                .build());
        }
        if (notifyJs) {
            PrayerAudioPlugin.notifyStateChanged(getSnapshot());
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
        stopSelf();
    }

    private void syncAmbientPlayer() {
        if (!active || !playing || ambientMode == null || "none".equals(ambientMode)) {
            releaseAmbientPlayer();
            return;
        }
        String assetName;
        float vol;
        switch (ambientMode) {
            case "capilla":
                assetName = "native-audio/capilla.ogg";
                vol = 0.14f;
                break;
            case "lluvia":
                assetName = "native-audio/lluvia.ogg";
                vol = 0.18f;
                break;
            case "vigilia":
                assetName = "native-audio/vigilia.ogg";
                vol = 0.24f;
                break;
            default:
                releaseAmbientPlayer();
                return;
        }
        releaseAmbientPlayer();
        try {
            AssetFileDescriptor afd = getAssets().openFd(assetName);
            MediaPlayer mp = new MediaPlayer();
            mp.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build());
            mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            afd.close();
            mp.setLooping(true);
            mp.setVolume(vol, vol);
            mp.prepare();
            mp.start();
            ambientPlayer = mp;
        } catch (Exception ignored) {
        }
    }

    private void triggerNativeHaptic(String kind) {
        try {
            Vibrator vibrator = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) vibrator = vm.getDefaultVibrator();
            } else {
                //noinspection deprecation
                vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator == null || !vibrator.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                VibrationEffect effect = "mystery".equals(kind)
                    ? VibrationEffect.createWaveform(
                        new long[]{0, 28, 70, 42},
                        new int[]{0, 180, 0, 235},
                        -1
                    )
                    : VibrationEffect.createOneShot(30, 195);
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
                vibrator.vibrate(30);
            }
        } catch (Exception ignored) {
        }
    }

    private void playNativeChime() {
        releaseChimePlayer();
        try {
            AssetFileDescriptor afd = getAssets().openFd("native-audio/chime.ogg");
            MediaPlayer mp = new MediaPlayer();
            mp.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
            mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            afd.close();
            mp.setVolume(0.55f, 0.55f);
            mp.setOnCompletionListener(p -> releaseChimePlayer());
            mp.prepare();
            mp.start();
            chimePlayer = mp;
        } catch (Exception ignored) {
        }
    }

    private void scheduleDelayed(int ms, Runnable r) {
        if (pendingRunnable != null) {
            mainHandler.removeCallbacks(pendingRunnable);
        }
        pendingRunnable = r;
        mainHandler.postDelayed(r, ms);
    }

    private void cancelTimers() {
        if (pendingRunnable != null) {
            mainHandler.removeCallbacks(pendingRunnable);
            pendingRunnable = null;
        }
        if (autoStopRunnable != null) {
            mainHandler.removeCallbacks(autoStopRunnable);
            autoStopRunnable = null;
        }
    }

    private void releaseVoicePlayer() {
        if (voicePlayer != null) {
            try {
                voicePlayer.stop();
            } catch (Exception ignored) {
            }
            try {
                voicePlayer.release();
            } catch (Exception ignored) {
            }
            voicePlayer = null;
        }
    }

    private void releaseAmbientPlayer() {
        if (ambientPlayer != null) {
            try {
                ambientPlayer.stop();
            } catch (Exception ignored) {
            }
            try {
                ambientPlayer.release();
            } catch (Exception ignored) {
            }
            ambientPlayer = null;
        }
    }

    private void releaseChimePlayer() {
        if (chimePlayer != null) {
            try {
                chimePlayer.stop();
            } catch (Exception ignored) {
            }
            try {
                chimePlayer.release();
            } catch (Exception ignored) {
            }
            chimePlayer = null;
        }
    }

    private void emitState() {
        PrayerAudioPlugin.notifyStateChanged(getSnapshot());
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Oración en audio",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Controles de reproducción y audio continuo con la pantalla apagada");
            channel.setShowBadge(false);
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    private void startForegroundWithNotification() {
        Notification notification = buildNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private void updateMediaSessionAndNotification() {
        String stepLabel = completed
            ? "Oración concluida · Amén"
            : ((stepIdx >= 0 && stepIdx < steps.size()) ? steps.get(stepIdx).label : sessionTitle);

        if (mediaSession != null) {
            long actions = PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_PLAY
                | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                | PlaybackState.ACTION_STOP;
            int pbState = playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
            mediaSession.setPlaybackState(new PlaybackState.Builder()
                .setActions(actions)
                .setState(pbState, 0, rate)
                .build());
            mediaSession.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, stepLabel)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, sessionTitle)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, "Devocionario Pasionista")
                .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, largeIcon)
                .build());
        }

        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && active) {
            nm.notify(NOTIFICATION_ID, buildNotification());
        }
    }

    private Notification buildNotification() {
        String stepLabel = completed
            ? "Oración concluida · Amén"
            : ((stepIdx >= 0 && stepIdx < steps.size()) ? steps.get(stepIdx).label : sessionTitle);

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent openPending = PendingIntent.getActivity(this, 0, openIntent, piFlags);

        PendingIntent prevPending = makeActionPending(ACTION_PREV, 10, piFlags);
        PendingIntent togglePending = makeActionPending(ACTION_TOGGLE, 11, piFlags);
        PendingIntent nextPending = makeActionPending(ACTION_NEXT, 12, piFlags);
        PendingIntent stopPending = makeActionPending(ACTION_STOP, 13, piFlags);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);

        builder
            .setSmallIcon(R.drawable.ic_stat_signum)
            .setLargeIcon(largeIcon)
            .setColor(0xFF8B1D1D)
            .setContentTitle(sessionTitle)
            .setContentText(stepLabel)
            .setSubText((stepIdx + 1) + " / " + Math.max(1, steps.size()))
            .setContentIntent(openPending)
            .setOngoing(playing)
            .setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(android.R.drawable.ic_media_previous, "Anterior", prevPending)
            .addAction(
                playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                playing ? "Pausar" : "Continuar",
                togglePending
            )
            .addAction(android.R.drawable.ic_media_next, "Siguiente", nextPending)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Detener", stopPending);

        if (mediaSession != null) {
            builder.setStyle(new Notification.MediaStyle()
                .setMediaSession(mediaSession.getSessionToken())
                .setShowActionsInCompactView(0, 1, 2));
        }

        return builder.build();
    }

    private PendingIntent makeActionPending(String action, int reqCode, int flags) {
        Intent i = new Intent(this, PrayerAudioService.class);
        i.setAction(action);
        return PendingIntent.getService(this, reqCode, i, flags);
    }

    private void acquireWakeLock() {
        if (wakeLock == null) {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "DevocionarioPasionista::NativeAudioLock");
                wakeLock.setReferenceCounted(false);
            }
        }
        if (wakeLock != null && !wakeLock.isHeld()) {
            wakeLock.acquire(2 * 60 * 60 * 1000L);
        }
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {
            }
        }
    }

    private void requestAudioFocus() {
        if (audioManager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (audioFocusRequest == null) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build();
                audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(attrs)
                    .setOnAudioFocusChangeListener(focusListener)
                    .setWillPauseWhenDucked(false)
                    .build();
            }
            audioManager.requestAudioFocus(audioFocusRequest);
        } else {
            audioManager.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
        }
    }

    private void abandonAudioFocus() {
        if (audioManager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (audioFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(audioFocusRequest);
            }
        } else {
            audioManager.abandonAudioFocus(focusListener);
        }
    }

    @Override
    public void onDestroy() {
        unregisterVolumeObserver();
        cancelTimers();
        active = false;
        playing = false;
        releaseVoicePlayer();
        releaseAmbientPlayer();
        releaseChimePlayer();
        releaseWakeLock();
        abandonAudioFocus();
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
            mediaSession = null;
        }
        if (instance == this) {
            instance = null;
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
