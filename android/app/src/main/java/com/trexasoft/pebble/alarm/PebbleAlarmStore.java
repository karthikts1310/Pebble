package com.trexasoft.pebble.alarm;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import com.trexasoft.pebble.MainActivity;
import com.trexasoft.pebble.R;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public final class PebbleAlarmStore {
    public static final int MAX_RETRIES = 3;
    private static final String PREFS_NAME = "pebble_alarms_prefs";
    private static final String KEY_ALARMS = "alarms_json";
    private static final String KEY_SOUND_ENABLED = "sound_enabled";
    private static final String KEY_VIBRATION_ENABLED = "vibration_enabled";
    private static final String KEY_PENDING_ACTIONS = "pending_actions_json";

    private PebbleAlarmStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static synchronized JSONArray loadAlarms(Context context) {
        String raw = prefs(context).getString(KEY_ALARMS, "[]");
        try {
            return new JSONArray(raw);
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    public static synchronized void saveAlarms(Context context, JSONArray alarms) {
        prefs(context).edit().putString(KEY_ALARMS, alarms.toString()).apply();
    }

    public static synchronized void setAudioPrefs(Context context, boolean soundEnabled, boolean vibrationEnabled) {
        prefs(context)
            .edit()
            .putBoolean(KEY_SOUND_ENABLED, soundEnabled)
            .putBoolean(KEY_VIBRATION_ENABLED, vibrationEnabled)
            .apply();
    }

    public static boolean isSoundEnabled(Context context) {
        return prefs(context).getBoolean(KEY_SOUND_ENABLED, true);
    }

    public static boolean isVibrationEnabled(Context context) {
        return prefs(context).getBoolean(KEY_VIBRATION_ENABLED, true);
    }

    public static int rawResourceForPreset(String soundPreset) {
        if ("soft".equals(soundPreset)) return R.raw.pebble_soft;
        if ("pulse".equals(soundPreset)) return R.raw.pebble_pulse;
        if ("chime".equals(soundPreset)) return R.raw.pebble_chime;
        if ("bell".equals(soundPreset)) return R.raw.pebble_bell;
        return R.raw.pebble_fresh;
    }

    public static synchronized JSONObject findAlarm(Context context, String alarmId) {
        if (alarmId == null) return null;
        JSONArray arr = loadAlarms(context);
        for (int i = 0; i < arr.length(); i++) {
            JSONObject obj = arr.optJSONObject(i);
            if (obj != null && alarmId.equals(obj.optString("id"))) {
                return obj;
            }
        }
        return null;
    }

    public static synchronized void updateAlarmSchedule(
        Context context,
        String alarmId,
        long nextTriggerAtMs,
        int retryCount
    ) {
        if (alarmId == null) return;
        JSONArray arr = loadAlarms(context);
        JSONArray next = new JSONArray();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject obj = arr.optJSONObject(i);
            if (obj == null) continue;
            if (alarmId.equals(obj.optString("id"))) {
                try {
                    obj.put("triggerAtMs", nextTriggerAtMs);
                    obj.put("retryCount", retryCount);
                } catch (JSONException ignored) {}
            }
            next.put(obj);
        }
        saveAlarms(context, next);
    }

    public static int requestCodeForAlarm(String alarmId) {
        return alarmId == null ? 0 : (alarmId.hashCode() & 0x7fffffff);
    }

    public static int missedNotifIdForAlarm(String alarmId) {
        return 72000 + (alarmId == null ? 0 : (alarmId.hashCode() & 0x0fff));
    }

    public static PendingIntent buildTriggerPendingIntent(Context context, String alarmId, int flags) {
        Intent intent = new Intent(context, PebbleAlarmReceiver.class);
        intent.setAction(PebbleAlarmReceiver.ACTION_TRIGGER);
        intent.putExtra(PebbleAlarmReceiver.EXTRA_ALARM_ID, alarmId);
        return PendingIntent.getBroadcast(context, requestCodeForAlarm(alarmId), intent, flags);
    }

    public static void scheduleTrigger(Context context, String alarmId, long triggerAtMs) {
        if (alarmId == null || triggerAtMs <= 0) return;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = buildTriggerPendingIntent(
            context,
            alarmId,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()) {
            Intent showIntent = new Intent(context, MainActivity.class);
            showIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            showIntent.putExtra(PebbleAlarmReceiver.EXTRA_ALARM_ID, alarmId);
            PendingIntent showPi = PendingIntent.getActivity(
                context,
                requestCodeForAlarm(alarmId) ^ 303,
                showIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            am.setAlarmClock(new AlarmManager.AlarmClockInfo(triggerAtMs, showPi), pi);
        } else {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
        }
    }

    public static void cancelTrigger(Context context, String alarmId) {
        if (alarmId == null) return;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = buildTriggerPendingIntent(
            context,
            alarmId,
            PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
        );
        if (pi != null && am != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }

    public static long findNextUpcomingAfter(JSONObject alarm, long afterMs) {
        if (alarm == null) return -1L;
        JSONArray upcoming = alarm.optJSONArray("upcomingTriggerMs");
        if (upcoming == null) return -1L;
        for (int i = 0; i < upcoming.length(); i++) {
            long ts = upcoming.optLong(i, -1L);
            if (ts > afterMs) {
                return ts;
            }
        }
        return -1L;
    }

    public static void rescheduleAllFromStorage(Context context) {
        long now = System.currentTimeMillis();
        JSONArray alarms = loadAlarms(context);
        for (int i = 0; i < alarms.length(); i++) {
            JSONObject obj = alarms.optJSONObject(i);
            if (obj == null) continue;
            String id = obj.optString("id", "");
            if (id.isEmpty()) continue;
            long triggerAt = obj.optLong("triggerAtMs", -1L);
            if (triggerAt <= now - 60_000L) {
                long next = findNextUpcomingAfter(obj, now);
                if (next > 0) {
                    updateAlarmSchedule(context, id, next, 0);
                    scheduleTrigger(context, id, next);
                }
            } else if (triggerAt > 0) {
                scheduleTrigger(context, id, triggerAt);
            }
        }
    }

    public static synchronized void appendPendingAction(
        Context context,
        String alarmId,
        String action,
        int snoozeMinutes
    ) {
        if (alarmId == null || action == null) return;
        String raw = prefs(context).getString(KEY_PENDING_ACTIONS, "[]");
        JSONArray arr;
        try {
            arr = new JSONArray(raw);
        } catch (JSONException e) {
            arr = new JSONArray();
        }
        JSONObject item = new JSONObject();
        try {
            item.put("alarmId", alarmId);
            item.put("action", action);
            item.put("atMs", System.currentTimeMillis());
            if (snoozeMinutes > 0) {
                item.put("snoozeMinutes", snoozeMinutes);
            }
            arr.put(item);
        } catch (JSONException ignored) {}
        prefs(context).edit().putString(KEY_PENDING_ACTIONS, arr.toString()).apply();
    }

    public static synchronized JSONArray consumePendingActions(Context context) {
        String raw = prefs(context).getString(KEY_PENDING_ACTIONS, "[]");
        prefs(context).edit().putString(KEY_PENDING_ACTIONS, "[]").apply();
        try {
            return new JSONArray(raw);
        } catch (JSONException e) {
            return new JSONArray();
        }
    }
}
