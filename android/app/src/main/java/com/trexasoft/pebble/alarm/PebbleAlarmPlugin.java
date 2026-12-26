package com.trexasoft.pebble.alarm;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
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
import org.json.JSONArray;
import org.json.JSONObject;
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

    private JSObject buildPermissionStatus() {
        Context ctx = getContext();
        String notifStatus;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            PermissionState state = getPermissionState("notifications");
            if (state == PermissionState.GRANTED || NotificationManagerCompat.from(ctx).areNotificationsEnabled()) {
                notifStatus = "granted";
            } else if (state == PermissionState.DENIED) {
                notifStatus = "denied";
            } else {
                notifStatus = "prompt";
            }
        } else {
            notifStatus = NotificationManagerCompat.from(ctx).areNotificationsEnabled() ? "granted" : "denied";
        }

        boolean exactAlarm = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            exactAlarm = am != null && am.canScheduleExactAlarms();
        }

        JSObject out = new JSObject();
        out.put("notifications", notifStatus);
        out.put("exactAlarm", exactAlarm);
        return out;
    }

    @PluginMethod
    public void getPermissionsStatus(PluginCall call) {
        call.resolve(buildPermissionStatus());
    }

    @PluginMethod
    public void requestAlarmPermissions(PluginCall call) {
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            getPermissionState("notifications") != PermissionState.GRANTED
        ) {
            requestPermissionForAlias("notifications", call, "onNotificationsPermissionResult");
            return;
        }
        call.resolve(buildPermissionStatus());
    }

    @PermissionCallback
    private void onNotificationsPermissionResult(PluginCall call) {
        call.resolve(buildPermissionStatus());
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void openBatteryOptimizationSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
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
