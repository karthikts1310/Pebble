package com.trexasoft.pebble.alarm;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.content.ContextCompat;
import org.json.JSONObject;

public class PebbleAlarmReceiver extends BroadcastReceiver {
    public static final String ACTION_TRIGGER = "com.trexasoft.pebble.alarm.TRIGGER";
    public static final String ACTION_SNOOZE = "com.trexasoft.pebble.alarm.SNOOZE";
    public static final String ACTION_DISMISS = "com.trexasoft.pebble.alarm.DISMISS";

    public static final String EXTRA_ALARM_ID = "alarmId";
    public static final String EXTRA_SNOOZE_MINS = "snoozeMinutes";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        String alarmId = intent.getStringExtra(EXTRA_ALARM_ID);
        if (action == null || alarmId == null || alarmId.isEmpty()) return;

        if (ACTION_TRIGGER.equals(action)) {
            Intent serviceIntent = new Intent(context, PebbleAlarmService.class);
            serviceIntent.setAction(PebbleAlarmService.ACTION_RING);
            serviceIntent.putExtra(EXTRA_ALARM_ID, alarmId);
            ContextCompat.startForegroundService(context, serviceIntent);
            return;
        }

        if (ACTION_SNOOZE.equals(action)) {
            JSONObject alarm = PebbleAlarmStore.findAlarm(context, alarmId);
            int snoozeMins = intent.getIntExtra(
                EXTRA_SNOOZE_MINS,
                alarm != null ? alarm.optInt("snoozeMinutes", 10) : 10
            );
            performSnooze(context, alarmId, snoozeMins);
            return;
        }

        if (ACTION_DISMISS.equals(action)) {
            performDismiss(context, alarmId);
        }
    }

    public static void performSnooze(Context context, String alarmId, int requestedSnoozeMins) {
        if (context == null || alarmId == null || alarmId.isEmpty()) return;
        Context appCtx = context.getApplicationContext();

        appCtx.stopService(new Intent(appCtx, PebbleAlarmService.class));

        NotificationManager nm = (NotificationManager) appCtx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(PebbleAlarmStore.missedNotifIdForAlarm(alarmId));
        }

        JSONObject alarm = PebbleAlarmStore.findAlarm(appCtx, alarmId);
        int fallbackMins = alarm != null ? alarm.optInt("snoozeMinutes", 10) : 10;
        int snoozeMins = Math.max(1, Math.min(120, requestedSnoozeMins > 0 ? requestedSnoozeMins : fallbackMins));

        long now = System.currentTimeMillis();
        long nextMs = now + snoozeMins * 60_000L;
        PebbleAlarmStore.updateAlarmSchedule(appCtx, alarmId, nextMs, 0);
        PebbleAlarmStore.scheduleTrigger(appCtx, alarmId, nextMs);
        PebbleAlarmStore.appendPendingAction(appCtx, alarmId, "snooze", snoozeMins);
        PebbleAlarmPlugin.notifyPendingActionsChanged();
    }

    public static void performDismiss(Context context, String alarmId) {
        if (context == null || alarmId == null || alarmId.isEmpty()) return;
        Context appCtx = context.getApplicationContext();

        appCtx.stopService(new Intent(appCtx, PebbleAlarmService.class));

        NotificationManager nm = (NotificationManager) appCtx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(PebbleAlarmStore.missedNotifIdForAlarm(alarmId));
        }

        long now = System.currentTimeMillis();
        JSONObject alarm = PebbleAlarmStore.findAlarm(appCtx, alarmId);
        long nextOccurrence = PebbleAlarmStore.findNextUpcomingAfter(alarm, now);
        if (nextOccurrence > 0) {
            PebbleAlarmStore.updateAlarmSchedule(appCtx, alarmId, nextOccurrence, 0);
            PebbleAlarmStore.scheduleTrigger(appCtx, alarmId, nextOccurrence);
        } else {
            PebbleAlarmStore.updateAlarmSchedule(appCtx, alarmId, -1L, 0);
            PebbleAlarmStore.cancelTrigger(appCtx, alarmId);
        }
        PebbleAlarmStore.appendPendingAction(appCtx, alarmId, "dismiss", 0);
        PebbleAlarmPlugin.notifyPendingActionsChanged();
    }
}
