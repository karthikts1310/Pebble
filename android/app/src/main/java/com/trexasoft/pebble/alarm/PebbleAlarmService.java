package com.trexasoft.pebble.alarm;

import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.content.res.AssetFileDescriptor;
import android.database.ContentObserver;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.Settings;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import com.trexasoft.pebble.MainActivity;
import com.trexasoft.pebble.R;
import org.json.JSONObject;
import java.util.concurrent.atomic.AtomicBoolean;

public class PebbleAlarmService extends Service {
    public static final String ACTION_RING = "com.trexasoft.pebble.alarm.ACTION_RING";
    public static final String ACTION_STOP = "com.trexasoft.pebble.alarm.ACTION_STOP";

    private static final String CHANNEL_RINGING_ID = "pebble_alarm_ringing_v1";
    private static final String CHANNEL_MISSED_ID = "pebble_alarm_missed_v1";
    private static final int FOREGROUND_NOTIF_ID = 71001;
    private static final long RING_DURATION_MS = 30_000L;
    private static final String VOLUME_CHANGED_ACTION = "android.media.VOLUME_CHANGED_ACTION";
    private static final String EXTRA_VOLUME_STREAM_TYPE = "android.media.EXTRA_VOLUME_STREAM_TYPE";
    private static final String EXTRA_VOLUME_STREAM_VALUE = "android.media.EXTRA_VOLUME_STREAM_VALUE";
    private static final String EXTRA_PREV_VOLUME_STREAM_VALUE = "android.media.EXTRA_PREV_VOLUME_STREAM_VALUE";

    private final Handler handler = new Handler(Looper.getMainLooper());
    private static volatile String currentRingingAlarmId = null;
    private static final AtomicBoolean snoozeTriggered = new AtomicBoolean(false);
    private static volatile int initialAlarmVolume = -1;
    private static volatile long ringStartedAtElapsedMs = 0L;

    private MediaPlayer mediaPlayer;
    private Vibrator vibrator;
    private PowerManager.WakeLock cpuWakeLock;
    private PowerManager.WakeLock screenWakeLock;
    private Runnable timeoutRunnable;
    private String activeAlarmId;
    private BroadcastReceiver hardwareReceiver;
    private ContentObserver volumeObserver;
    private boolean hardwareWatchersRegistered = false;

    public static String getCurrentRingingAlarmId() {
        return currentRingingAlarmId;
    }

    public static long getRingStartedAtElapsedMs() {
        return ringStartedAtElapsedMs;
    }

    public static long getRingDurationMs() {
        return RING_DURATION_MS;
    }

    public static boolean snoozeActiveAlarm(Context context) {
        String alarmId = currentRingingAlarmId;
        if (alarmId == null || alarmId.isEmpty()) return false;
        if (!snoozeTriggered.compareAndSet(false, true)) return false;
        currentRingingAlarmId = null;

        Context appCtx = context.getApplicationContext();
        restoreInitialAlarmVolume(appCtx);
        JSONObject alarm = PebbleAlarmStore.findAlarm(appCtx, alarmId);
        int snoozeMins = alarm != null ? alarm.optInt("snoozeMinutes", 10) : 10;
        PebbleAlarmReceiver.performSnooze(appCtx, alarmId, snoozeMins);
        return true;
    }

    private static void restoreInitialAlarmVolume(Context context) {
        int savedVol = initialAlarmVolume;
        if (savedVol < 0) return;
        try {
            AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
            if (am != null && am.getStreamVolume(AudioManager.STREAM_ALARM) != savedVol) {
                am.setStreamVolume(AudioManager.STREAM_ALARM, savedVol, 0);
            }
        } catch (SecurityException | IllegalArgumentException ignored) {
            // Do Not Disturb policies may restrict programmatic volume updates on some devices
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ensureChannels();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_STOP.equals(action)) {
            stopRingingResources();
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }

        String alarmId = intent != null ? intent.getStringExtra(PebbleAlarmReceiver.EXTRA_ALARM_ID) : null;
        if (alarmId == null || alarmId.isEmpty()) {
            stopSelf();
            return START_NOT_STICKY;
        }

        JSONObject alarm = PebbleAlarmStore.findAlarm(this, alarmId);
        if (alarm == null) {
            stopSelf();
            return START_NOT_STICKY;
        }

        stopRingingResources();
        activeAlarmId = alarmId;
        currentRingingAlarmId = alarmId;
        snoozeTriggered.set(false);
        ringStartedAtElapsedMs = SystemClock.elapsedRealtime();

        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        initialAlarmVolume = am != null ? am.getStreamVolume(AudioManager.STREAM_ALARM) : -1;

        String title = alarm.optString("title", "Alarm");
        String workspaceName = alarm.optString("workspaceName", "");
        String clockLabel = alarm.optString("clockLabel", "");
        String recurrenceLabel = alarm.optString("recurrenceLabel", "Alarm");
        String soundPreset = alarm.optString("soundPreset", "fresh");
        int snoozeMinutes = Math.max(1, alarm.optInt("snoozeMinutes", 10));
        int repeatIntervalMins = Math.max(0, alarm.optInt("repeatIntervalMins", 5));
        int retryCount = Math.max(0, alarm.optInt("retryCount", 0));

        Notification notification = buildRingingNotification(
            alarmId,
            title,
            workspaceName,
            clockLabel,
            recurrenceLabel,
            snoozeMinutes,
            retryCount
        );

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                FOREGROUND_NOTIF_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            );
        } else {
            startForeground(FOREGROUND_NOTIF_ID, notification);
        }

        boolean soundEnabled = PebbleAlarmStore.isSoundEnabled(this);
        boolean vibrationEnabled = PebbleAlarmStore.isVibrationEnabled(this);

        acquireRingingWakeLocks();

        if (soundEnabled && !"vibrate".equals(soundPreset)) {
            startSoundLoop(soundPreset);
        }
        if (vibrationEnabled) {
            startVibrationLoop();
        }

        startHardwareSnoozeWatchers();
        MainActivity.syncAlarmWindowState(true);
        launchLockScreenUiIfNeeded(alarmId);

        timeoutRunnable = () -> {
            stopRingingResources();
            stopForeground(STOP_FOREGROUND_REMOVE);
            handleUnansweredTimeout(alarmId, title, clockLabel, snoozeMinutes, repeatIntervalMins, retryCount);
            stopSelf();
        };
        handler.postDelayed(timeoutRunnable, RING_DURATION_MS);

        return START_NOT_STICKY;
    }

    private void startHardwareSnoozeWatchers() {
        if (hardwareWatchersRegistered) return;
        hardwareWatchersRegistered = true;

        hardwareReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (intent == null || currentRingingAlarmId == null) return;
                String act = intent.getAction();
                if (Intent.ACTION_SCREEN_OFF.equals(act)) {
                    if (SystemClock.elapsedRealtime() - ringStartedAtElapsedMs < 1_500L) return;
                    snoozeActiveAlarm(context);
                    return;
                }
                if (VOLUME_CHANGED_ACTION.equals(act)) {
                    if (SystemClock.elapsedRealtime() - ringStartedAtElapsedMs < 350L) return;
                    int streamType = intent.getIntExtra(EXTRA_VOLUME_STREAM_TYPE, -1);
                    int newVal = intent.getIntExtra(EXTRA_VOLUME_STREAM_VALUE, -1);
                    int prevVal = intent.getIntExtra(EXTRA_PREV_VOLUME_STREAM_VALUE, -1);
                    boolean isRelevantStream =
                        streamType == AudioManager.STREAM_ALARM ||
                        streamType == AudioManager.STREAM_RING ||
                        streamType == AudioManager.STREAM_MUSIC;
                    if (isRelevantStream && newVal != prevVal) {
                        snoozeActiveAlarm(context);
                    }
                }
            }
        };

        IntentFilter filter = new IntentFilter();
        filter.addAction(Intent.ACTION_SCREEN_OFF);
        filter.addAction(VOLUME_CHANGED_ACTION);
        ContextCompat.registerReceiver(this, hardwareReceiver, filter, ContextCompat.RECEIVER_EXPORTED);

        volumeObserver = new ContentObserver(handler) {
            @Override
            public void onChange(boolean selfChange) {
                if (currentRingingAlarmId == null) return;
                if (SystemClock.elapsedRealtime() - ringStartedAtElapsedMs < 350L) return;
                AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                if (am != null && initialAlarmVolume >= 0) {
                    int nowVol = am.getStreamVolume(AudioManager.STREAM_ALARM);
                    if (nowVol != initialAlarmVolume) {
                        snoozeActiveAlarm(PebbleAlarmService.this);
                    }
                }
            }
        };
        try {
            getContentResolver().registerContentObserver(
                Settings.System.CONTENT_URI,
                true,
                volumeObserver
            );
        } catch (Exception ignored) {
            volumeObserver = null;
        }
    }

    private void stopHardwareSnoozeWatchers() {
        if (!hardwareWatchersRegistered) return;
        hardwareWatchersRegistered = false;
        if (hardwareReceiver != null) {
            try {
                unregisterReceiver(hardwareReceiver);
            } catch (Exception ignored) {}
            hardwareReceiver = null;
        }
        if (volumeObserver != null) {
            try {
                getContentResolver().unregisterContentObserver(volumeObserver);
            } catch (Exception ignored) {}
            volumeObserver = null;
        }
    }

    private void handleUnansweredTimeout(
        String alarmId,
        String title,
        String clockLabel,
        int snoozeMinutes,
        int repeatIntervalMins,
        int retryCount
    ) {
        long now = System.currentTimeMillis();
        JSONObject alarm = PebbleAlarmStore.findAlarm(this, alarmId);
        // Do not retry or notify if the alarm was paused or deleted while ringing
        if (alarm == null) {
            return;
        }

        if (repeatIntervalMins > 0 && retryCount < PebbleAlarmStore.MAX_RETRIES) {
            long nextRetryMs = now + repeatIntervalMins * 60_000L;
            PebbleAlarmStore.updateAlarmSchedule(this, alarmId, nextRetryMs, retryCount + 1);
            PebbleAlarmStore.scheduleTrigger(this, alarmId, nextRetryMs);
            postMissedNotification(
                alarmId,
                "Missed alarm: " + title,
                clockLabel + " · Will ring again in " + repeatIntervalMins + " min",
                snoozeMinutes,
                true
            );
        } else {
            long nextOccurrence = PebbleAlarmStore.findNextUpcomingAfter(alarm, now);
            if (nextOccurrence > 0) {
                PebbleAlarmStore.updateAlarmSchedule(this, alarmId, nextOccurrence, 0);
                PebbleAlarmStore.scheduleTrigger(this, alarmId, nextOccurrence);
            } else {
                PebbleAlarmStore.updateAlarmSchedule(this, alarmId, -1L, 0);
                PebbleAlarmStore.cancelTrigger(this, alarmId);
            }
            postMissedNotification(
                alarmId,
                "Missed alarm: " + title,
                clockLabel.isEmpty() ? "Tap to open Pebble" : "Scheduled for " + clockLabel,
                snoozeMinutes,
                false
            );
        }
    }

    private void ensureChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel ringing = new NotificationChannel(
            CHANNEL_RINGING_ID,
            "Active Alarms",
            NotificationManager.IMPORTANCE_HIGH
        );
        ringing.setDescription("Ringing alarms with 30-second audio alerts");
        ringing.setSound(null, null);
        ringing.enableVibration(false);
        ringing.setBypassDnd(true);
        ringing.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(ringing);

        NotificationChannel missed = new NotificationChannel(
            CHANNEL_MISSED_ID,
            "Missed Alarms",
            NotificationManager.IMPORTANCE_DEFAULT
        );
        missed.setDescription("Follow-up notices for unanswered alarms");
        missed.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(missed);
    }

    private PendingIntent buildAlarmActivityIntent(String alarmId) {
        Intent alarmIntent = new Intent(this, PebbleAlarmActivity.class);
        alarmIntent.setFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK |
            Intent.FLAG_ACTIVITY_CLEAR_TOP |
            Intent.FLAG_ACTIVITY_SINGLE_TOP
        );
        alarmIntent.putExtra(PebbleAlarmReceiver.EXTRA_ALARM_ID, alarmId);
        return PendingIntent.getActivity(
            this,
            PebbleAlarmStore.requestCodeForAlarm(alarmId) ^ 404,
            alarmIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    @SuppressWarnings("deprecation")
    private void acquireRingingWakeLocks() {
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm == null) return;

        try {
            cpuWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "pebble:alarm_cpu_wakelock");
            cpuWakeLock.setReferenceCounted(false);
            cpuWakeLock.acquire(RING_DURATION_MS + 5_000L);
        } catch (Exception ignored) {
            cpuWakeLock = null;
        }

        try {
            if (!pm.isInteractive()) {
                screenWakeLock = pm.newWakeLock(
                    PowerManager.SCREEN_BRIGHT_WAKE_LOCK |
                    PowerManager.ACQUIRE_CAUSES_WAKEUP |
                    PowerManager.ON_AFTER_RELEASE,
                    "pebble:alarm_screen_wakelock"
                );
                screenWakeLock.setReferenceCounted(false);
                screenWakeLock.acquire(RING_DURATION_MS);
            }
        } catch (Exception ignored) {
            screenWakeLock = null;
        }
    }

    private void releaseRingingWakeLocks() {
        if (screenWakeLock != null) {
            try {
                if (screenWakeLock.isHeld()) screenWakeLock.release();
            } catch (Exception ignored) {}
            screenWakeLock = null;
        }
        if (cpuWakeLock != null) {
            try {
                if (cpuWakeLock.isHeld()) cpuWakeLock.release();
            } catch (Exception ignored) {}
            cpuWakeLock = null;
        }
    }

    private void launchLockScreenUiIfNeeded(String alarmId) {
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        boolean screenOff = pm != null && !pm.isInteractive();
        boolean locked = km != null && km.isKeyguardLocked();
        if (!screenOff && !locked) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && !nm.canUseFullScreenIntent()) {
                return;
            }
        }

        try {
            Intent alarmIntent = new Intent(this, PebbleAlarmActivity.class);
            alarmIntent.setFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK |
                Intent.FLAG_ACTIVITY_CLEAR_TOP |
                Intent.FLAG_ACTIVITY_SINGLE_TOP
            );
            alarmIntent.putExtra(PebbleAlarmReceiver.EXTRA_ALARM_ID, alarmId);
            startActivity(alarmIntent);
        } catch (Exception ignored) {
            // Rely on notification fullScreenIntent when direct background start is restricted
        }
    }

    private PendingIntent buildOpenAppIntent(String alarmId) {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        openIntent.putExtra(PebbleAlarmReceiver.EXTRA_ALARM_ID, alarmId);
        return PendingIntent.getActivity(
            this,
            PebbleAlarmStore.requestCodeForAlarm(alarmId),
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private PendingIntent buildActionIntent(String action, String alarmId, int snoozeMinutes, int salt) {
        Intent intent = new Intent(this, PebbleAlarmReceiver.class);
        intent.setAction(action);
        intent.putExtra(PebbleAlarmReceiver.EXTRA_ALARM_ID, alarmId);
        intent.putExtra(PebbleAlarmReceiver.EXTRA_SNOOZE_MINS, snoozeMinutes);
        return PendingIntent.getBroadcast(
            this,
            (PebbleAlarmStore.requestCodeForAlarm(alarmId) ^ salt),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private Notification buildRingingNotification(
        String alarmId,
        String title,
        String workspaceName,
        String clockLabel,
        String recurrenceLabel,
        int snoozeMinutes,
        int retryCount
    ) {
        String header = retryCount > 0
            ? "Missed Alarm (" + retryCount + "/" + PebbleAlarmStore.MAX_RETRIES + "): " + title
            : "Alarm: " + title;
        String baseBody = clockLabel.isEmpty() ? recurrenceLabel : clockLabel + " · " + recurrenceLabel;
        String body = workspaceName.isEmpty() ? baseBody : workspaceName + " · " + baseBody;

        PendingIntent alarmUiPi = buildAlarmActivityIntent(alarmId);
        PendingIntent snoozePi = buildActionIntent(PebbleAlarmReceiver.ACTION_SNOOZE, alarmId, snoozeMinutes, 101);
        PendingIntent dismissPi = buildActionIntent(PebbleAlarmReceiver.ACTION_DISMISS, alarmId, snoozeMinutes, 202);

        NotificationCompat.Action snoozeAction = new NotificationCompat.Action.Builder(
            0,
            "Snooze " + snoozeMinutes + "m",
            snoozePi
        )
            .setAuthenticationRequired(false)
            .build();

        NotificationCompat.Action dismissAction = new NotificationCompat.Action.Builder(
            0,
            "Dismiss",
            dismissPi
        )
            .setAuthenticationRequired(false)
            .build();

        return new NotificationCompat.Builder(this, CHANNEL_RINGING_ID)
            .setSmallIcon(R.drawable.ic_stat_alarm)
            .setContentTitle(header)
            .setContentText(body)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(alarmUiPi)
            .setFullScreenIntent(alarmUiPi, true)
            .addAction(snoozeAction)
            .addAction(dismissAction)
            .build();
    }

    private void postMissedNotification(
        String alarmId,
        String title,
        String body,
        int snoozeMinutes,
        boolean includeActions
    ) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_MISSED_ID)
            .setSmallIcon(R.drawable.ic_stat_alarm)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(buildOpenAppIntent(alarmId));

        if (includeActions) {
            builder
                .addAction(0, "Snooze " + snoozeMinutes + "m", buildActionIntent(PebbleAlarmReceiver.ACTION_SNOOZE, alarmId, snoozeMinutes, 101))
                .addAction(0, "Dismiss", buildActionIntent(PebbleAlarmReceiver.ACTION_DISMISS, alarmId, snoozeMinutes, 202));
        }

        nm.notify(PebbleAlarmStore.missedNotifIdForAlarm(alarmId), builder.build());
    }

    private void startSoundLoop(String soundPreset) {
        int rawRes = PebbleAlarmStore.rawResourceForPreset(soundPreset);

        MediaPlayer mp = null;
        try (AssetFileDescriptor afd = getResources().openRawResourceFd(rawRes)) {
            if (afd == null) return;
            mp = new MediaPlayer();
            mp.setAudioAttributes(
                new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            );
            mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            mp.setLooping(true);
            mp.setOnErrorListener((player, what, extra) -> {
                stopRingingResources();
                return true;
            });
            mp.prepare();
            mp.start();
            mediaPlayer = mp;
        } catch (Exception ignored) {
            if (mp != null) {
                try {
                    mp.release();
                } catch (Exception ignored2) {}
            }
            mediaPlayer = null;
        }
    }

    private void startVibrationLoop() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) vibrator = vm.getDefaultVibrator();
            } else {
                vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator != null && vibrator.hasVibrator()) {
                long[] pattern = new long[] { 0, 400, 300, 400, 900 };
                vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
            }
        } catch (Exception ignored) {
            vibrator = null;
        }
    }

    private void stopRingingResources() {
        stopHardwareSnoozeWatchers();
        if (timeoutRunnable != null) {
            handler.removeCallbacks(timeoutRunnable);
            timeoutRunnable = null;
        }
        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) mediaPlayer.stop();
            } catch (Exception ignored) {}
            try {
                mediaPlayer.release();
            } catch (Exception ignored) {}
            mediaPlayer = null;
        }
        if (vibrator != null) {
            try {
                vibrator.cancel();
            } catch (Exception ignored) {}
            vibrator = null;
        }
        if (activeAlarmId != null) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.cancel(PebbleAlarmStore.missedNotifIdForAlarm(activeAlarmId));
            }
        }
        activeAlarmId = null;
        currentRingingAlarmId = null;
        initialAlarmVolume = -1;
        releaseRingingWakeLocks();
        PebbleAlarmActivity.closeIfOpen();
        MainActivity.syncAlarmWindowState(false);
    }

    @Override
    public void onDestroy() {
        stopRingingResources();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
