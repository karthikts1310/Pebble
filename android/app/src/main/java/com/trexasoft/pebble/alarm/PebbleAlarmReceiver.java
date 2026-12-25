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

        // Stop ringing service & clear any missed notification
        context.stopService(new Intent(context, PebbleAlarmService.class));

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(PebbleAlarmStore.missedNotifIdForAlarm(alarmId));
        }

        long now = System.currentTimeMillis();
        JSONObject alarm = PebbleAlarmStore.findAlarm(context, alarmId);

        if (ACTION_SNOOZE.equals(action)) {
            int snoozeMins = intent.getIntExtra(
                EXTRA_SNOOZE_MINS,
                alarm != null ? alarm.optInt("snoozeMinutes", 10) : 10
            );
            snoozeMins = Math.max(1, Math.min(120, snoozeMins));
            long nextMs = now + snoozeMins * 60_000L;
            PebbleAlarmStore.updateAlarmSchedule(context, alarmId, nextMs, 0);
            PebbleAlarmStore.scheduleTrigger(context, alarmId, nextMs);
            PebbleAlarmStore.appendPendingAction(context, alarmId, "snooze", snoozeMins);
            return;
        }

        if (ACTION_DISMISS.equals(action)) {
            long nextOccurrence = PebbleAlarmStore.findNextUpcomingAfter(alarm, now);
            if (nextOccurrence > 0) {
                PebbleAlarmStore.updateAlarmSchedule(context, alarmId, nextOccurrence, 0);
                PebbleAlarmStore.scheduleTrigger(context, alarmId, nextOccurrence);
            } else {
                PebbleAlarmStore.updateAlarmSchedule(context, alarmId, -1L, 0);
                PebbleAlarmStore.cancelTrigger(context, alarmId);
            }
            PebbleAlarmStore.appendPendingAction(context, alarmId, "dismiss", 0);
        }
    }
}
