package com.trexasoft.pebble.alarm;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.trexasoft.pebble.MainActivity;
import org.json.JSONArray;
import org.json.JSONObject;
import java.lang.ref.WeakReference;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

@CapacitorPlugin(
    name = "PebbleAlarm",
    permissions = {
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class PebbleAlarmPlugin extends Plugin {
    private static WeakReference<PebbleAlarmPlugin> activeInstance = new WeakReference<>(null);
    private static volatile boolean inAppAlarmRinging = false;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private MediaPlayer previewPlayer;
    private Vibrator previewVibrator;
    private Runnable previewStopRunnable;
    private AudioFocusRequest previewFocusRequest;
    private long promptRequestedAtMs = 0L;

    @Override
    public void load() {
        super.load();
        activeInstance = new WeakReference<>(this);
    }

    @Override
    protected void handleOnDestroy() {
        stopPreviewResources();
        if (activeInstance.get() == this) {
            activeInstance = new WeakReference<>(null);
        }
        inAppAlarmRinging = false;
        super.handleOnDestroy();
    }

    public static boolean isInAppAlarmRinging() {
        return inAppAlarmRinging;
    }

    public static void notifyPendingActionsChanged() {
        PebbleAlarmPlugin plugin = activeInstance.get();
        if (plugin != null) {
            plugin.mainHandler.post(() -> plugin.notifyListeners("pendingActionsChanged", new JSObject()));
        }
    }

    public static void notifyInAppHardwareSnooze() {
        PebbleAlarmPlugin plugin = activeInstance.get();
        if (plugin != null) {
            plugin.mainHandler.post(() -> plugin.notifyListeners("hardwareSnooze", new JSObject()));
        }
    }

    private JSObject buildPermissionStatus() {
        Context ctx = getContext();
        boolean systemNotificationsEnabled = NotificationManagerCompat.from(ctx).areNotificationsEnabled();
        String notifStatus;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            PermissionState state = getPermissionState("notifications");
            if (state == PermissionState.GRANTED && systemNotificationsEnabled) {
                notifStatus = "granted";
            } else if (!systemNotificationsEnabled || state == PermissionState.DENIED) {
                notifStatus = "denied";
            } else {
                notifStatus = "prompt";
            }
        } else {
            notifStatus = systemNotificationsEnabled ? "granted" : "denied";
        }

        boolean exactAlarm = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            exactAlarm = am != null && am.canScheduleExactAlarms();
        }

        boolean fullScreenIntent = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            fullScreenIntent = nm != null && nm.canUseFullScreenIntent();
        }

        JSObject out = new JSObject();
        out.put("notifications", notifStatus);
        out.put("exactAlarm", exactAlarm);
        out.put("fullScreenIntent", fullScreenIntent);
        return out;
    }

    private void launchAppDetailsSettings(Context ctx) {
        Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        fallback.setData(Uri.parse("package:" + ctx.getPackageName()));
        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(fallback);
    }

    private void launchNotificationSettings(Context ctx) {
        Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
        intent.putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(intent);
        } catch (Exception e) {
            launchAppDetailsSettings(ctx);
        }
    }

    @PluginMethod
    public void getPermissionsStatus(PluginCall call) {
        call.resolve(buildPermissionStatus());
    }

    @PluginMethod
    public void requestAlarmPermissions(PluginCall call) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (getPermissionState("notifications") != PermissionState.GRANTED) {
                promptRequestedAtMs = System.currentTimeMillis();
                requestPermissionForAlias("notifications", call, "onNotificationsPermissionResult");
                return;
            }
            if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) {
                launchNotificationSettings(ctx);
            }
        } else if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) {
            launchNotificationSettings(ctx);
        }
        call.resolve(buildPermissionStatus());
    }

    @PermissionCallback
    private void onNotificationsPermissionResult(PluginCall call) {
        JSObject status = buildPermissionStatus();
        long elapsedMs = System.currentTimeMillis() - promptRequestedAtMs;
        if (!"granted".equals(status.optString("notifications")) && elapsedMs < 350L) {
            launchNotificationSettings(getContext());
        }
        call.resolve(status);
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        launchNotificationSettings(getContext());
        call.resolve();
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
            intent.setData(Uri.parse("package:" + ctx.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                ctx.startActivity(intent);
            } catch (Exception e) {
                launchAppDetailsSettings(ctx);
            }
        } else {
            launchNotificationSettings(ctx);
        }
        call.resolve();
    }

    @PluginMethod
    public void openFullScreenIntentSettings(PluginCall call) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            Intent intent = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT);
            intent.setData(Uri.parse("package:" + ctx.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                ctx.startActivity(intent);
            } catch (Exception e) {
                launchAppDetailsSettings(ctx);
            }
        } else {
            launchNotificationSettings(ctx);
        }
        call.resolve();
    }

    @PluginMethod
    public void getActiveRingingAlarmId(PluginCall call) {
        JSObject res = new JSObject();
        res.put("alarmId", PebbleAlarmService.getCurrentRingingAlarmId());
        call.resolve(res);
    }

    @PluginMethod
    public void openBatteryOptimizationSettings(PluginCall call) {
        Context ctx = getContext();
        Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(intent);
        } catch (Exception e) {
            launchAppDetailsSettings(ctx);
        }
        call.resolve();
    }

    @PluginMethod
    public void setAudioPrefs(PluginCall call) {
        boolean soundEnabled = Boolean.TRUE.equals(call.getBoolean("soundEnabled", true));
        boolean vibrationEnabled = Boolean.TRUE.equals(call.getBoolean("vibrationEnabled", true));
        PebbleAlarmStore.setAudioPrefs(getContext(), soundEnabled, vibrationEnabled);
        call.resolve();
    }

    @PluginMethod
    public void setInAppAlarmRinging(PluginCall call) {
        boolean ringing = Boolean.TRUE.equals(call.getBoolean("ringing", false));
        inAppAlarmRinging = ringing;
        MainActivity.syncAlarmWindowState(ringing || PebbleAlarmService.getCurrentRingingAlarmId() != null);
        call.resolve();
    }

    @PluginMethod
    public void previewTone(PluginCall call) {
        String soundPreset = call.getString("soundPreset", "fresh");
        if (soundPreset == null || soundPreset.isEmpty()) soundPreset = "fresh";
        boolean vibrate = Boolean.TRUE.equals(call.getBoolean("vibrate", true));
        Integer durationObj = call.getInt("durationMs", 8000);
        int durationMs = Math.max(1000, Math.min(15000, durationObj != null ? durationObj : 8000));

        stopPreviewResources();

        Context ctx = getContext();
        AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
        boolean alarmVolumeZero = am != null && am.getStreamVolume(AudioManager.STREAM_ALARM) == 0;
        boolean played = false;

        if (vibrate) {
            triggerPreviewVibration(ctx, soundPreset);
        }

        if (!"vibrate".equals(soundPreset)) {
            int rawRes = PebbleAlarmStore.rawResourceForPreset(soundPreset);
            MediaPlayer mp = null;
            try (AssetFileDescriptor afd = ctx.getResources().openRawResourceFd(rawRes)) {
                if (afd != null) {
                    AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build();

                    if (am != null) {
                        previewFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                            .setAudioAttributes(attrs)
                            .build();
                        am.requestAudioFocus(previewFocusRequest);
                    }

                    mp = new MediaPlayer();
                    mp.setAudioAttributes(attrs);
                    mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
                    mp.setLooping(true);
                    mp.setOnErrorListener((player, what, extra) -> {
                        stopPreviewResources();
                        return true;
                    });
                    mp.prepare();
                    mp.start();
                    previewPlayer = mp;
                    played = true;

                    previewStopRunnable = this::stopPreviewResources;
                    mainHandler.postDelayed(previewStopRunnable, durationMs);
                }
            } catch (Exception ignored) {
                if (mp != null) {
                    try {
                        mp.release();
                    } catch (Exception ignored2) {}
                }
                stopPreviewResources();
            }
        }

        JSObject res = new JSObject();
        res.put("played", played);
        res.put("alarmVolumeZero", alarmVolumeZero);
        call.resolve(res);
    }

    @PluginMethod
    public void stopPreviewTone(PluginCall call) {
        stopPreviewResources();
        call.resolve();
    }

    @PluginMethod
    public void vibrateOnce(PluginCall call) {
        String soundPreset = call.getString("soundPreset", "fresh");
        triggerPreviewVibration(getContext(), soundPreset);
        call.resolve();
    }

    private void triggerPreviewVibration(Context ctx, String soundPreset) {
        try {
            Vibrator vib;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                vib = vm != null ? vm.getDefaultVibrator() : null;
            } else {
                vib = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vib != null && vib.hasVibrator()) {
                previewVibrator = vib;
                long[] pattern;
                if ("vibrate".equals(soundPreset)) {
                    pattern = new long[] { 0, 320, 120, 320, 120, 320 };
                } else if ("pulse".equals(soundPreset)) {
                    pattern = new long[] { 0, 180, 90, 180, 90, 180 };
                } else {
                    pattern = new long[] { 0, 240, 120, 240 };
                }
                vib.vibrate(VibrationEffect.createWaveform(pattern, -1));
            }
        } catch (Exception ignored) {
            previewVibrator = null;
        }
    }

    private void stopPreviewResources() {
        if (previewStopRunnable != null) {
            mainHandler.removeCallbacks(previewStopRunnable);
            previewStopRunnable = null;
        }
        if (previewPlayer != null) {
            try {
                if (previewPlayer.isPlaying()) previewPlayer.stop();
            } catch (Exception ignored) {}
            try {
                previewPlayer.release();
            } catch (Exception ignored) {}
            previewPlayer = null;
        }
        if (previewVibrator != null) {
            try {
                previewVibrator.cancel();
            } catch (Exception ignored) {}
            previewVibrator = null;
        }
        if (previewFocusRequest != null) {
            try {
                AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
                if (am != null) {
                    am.abandonAudioFocusRequest(previewFocusRequest);
                }
            } catch (Exception ignored) {}
            previewFocusRequest = null;
        }
    }

    private void cancelStoredTriggers(Context ctx, JSONArray previous, Set<String> keepIds) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        for (int i = 0; i < previous.length(); i++) {
            JSONObject prev = previous.optJSONObject(i);
            if (prev == null) continue;
            String prevId = prev.optString("id", "");
            PebbleAlarmStore.cancelTrigger(ctx, prevId);
            if (!prevId.isEmpty() && !keepIds.contains(prevId) && nm != null) {
                nm.cancel(PebbleAlarmStore.missedNotifIdForAlarm(prevId));
            }
        }
    }

    @PluginMethod
    public void syncAlarms(PluginCall call) {
        Context ctx = getContext();
        JSArray incoming = call.getArray("alarms", new JSArray());
        boolean soundEnabled = call.getBoolean("soundEnabled", true);
        boolean vibrationEnabled = call.getBoolean("vibrationEnabled", true);

        PebbleAlarmStore.setAudioPrefs(ctx, soundEnabled, vibrationEnabled);

        Set<String> nextIds = new HashSet<>();
        for (int i = 0; i < incoming.length(); i++) {
            JSONObject obj = incoming.optJSONObject(i);
            if (obj == null) continue;
            String id = obj.optString("id", "");
            long triggerAtMs = obj.optLong("triggerAtMs", -1L);
            if (!id.isEmpty() && triggerAtMs > 0) {
                nextIds.add(id);
            }
        }

        // Cancel previously stored triggers and clear missed notifications for paused/removed alarms
        cancelStoredTriggers(ctx, PebbleAlarmStore.loadAlarms(ctx), nextIds);

        // Stop ringing immediately if the currently ringing alarm was paused or deleted
        String ringingId = PebbleAlarmService.getCurrentRingingAlarmId();
        if (ringingId != null && !nextIds.contains(ringingId)) {
            ctx.stopService(new Intent(ctx, PebbleAlarmService.class));
        }

        JSONArray nextStore = new JSONArray();
        int scheduled = 0;
        long now = System.currentTimeMillis();

        for (int i = 0; i < incoming.length(); i++) {
            JSONObject obj = incoming.optJSONObject(i);
            if (obj == null) continue;
            String id = obj.optString("id", "");
            long triggerAtMs = obj.optLong("triggerAtMs", -1L);
            if (id.isEmpty() || triggerAtMs <= 0) continue;

            nextStore.put(obj);
            if (triggerAtMs > now - 60_000L) {
                PebbleAlarmStore.scheduleTrigger(ctx, id, triggerAtMs);
                scheduled++;
            } else {
                long next = PebbleAlarmStore.findNextUpcomingAfter(obj, now);
                if (next > 0) {
                    PebbleAlarmStore.scheduleTrigger(ctx, id, next);
                    scheduled++;
                }
            }
        }

        PebbleAlarmStore.saveAlarms(ctx, nextStore);

        JSObject res = new JSObject();
        res.put("scheduled", scheduled);
        call.resolve(res);
    }

    @PluginMethod
    public void stopActiveRing(PluginCall call) {
        getContext().stopService(new Intent(getContext(), PebbleAlarmService.class));
        call.resolve();
    }

    @PluginMethod
    public void cancelAll(PluginCall call) {
        Context ctx = getContext();
        cancelStoredTriggers(ctx, PebbleAlarmStore.loadAlarms(ctx), Collections.emptySet());
        PebbleAlarmStore.saveAlarms(ctx, new JSONArray());

        ctx.stopService(new Intent(ctx, PebbleAlarmService.class));

        call.resolve();
    }

    @PluginMethod
    public void consumePendingActions(PluginCall call) {
        JSONArray pending = PebbleAlarmStore.consumePendingActions(getContext());
        JSObject res = new JSObject();
        res.put("actions", pending);
        call.resolve(res);
    }
}
