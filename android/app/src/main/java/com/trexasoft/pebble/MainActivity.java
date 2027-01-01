package com.trexasoft.pebble;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.trexasoft.pebble.alarm.PebbleAlarmPlugin;
import com.trexasoft.pebble.alarm.PebbleAlarmReceiver;
import com.trexasoft.pebble.alarm.PebbleAlarmService;
import java.lang.ref.WeakReference;

public class MainActivity extends BridgeActivity {
    private static WeakReference<MainActivity> activeInstance = new WeakReference<>(null);
    private int consumedHardwareSnoozeKey = -1;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PebbleAlarmPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        activeInstance = new WeakReference<>(this);
        applyAlarmWindowState(isAlarmCurrentlyActive(getIntent()));
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        applyAlarmWindowState(isAlarmCurrentlyActive(intent));
    }

    @Override
    public void onResume() {
        super.onResume();
        activeInstance = new WeakReference<>(this);
        applyAlarmWindowState(isAlarmCurrentlyActive(getIntent()));
    }

    @Override
    public void onDestroy() {
        if (activeInstance.get() == this) {
            activeInstance = new WeakReference<>(null);
        }
        super.onDestroy();
    }

    private boolean isAlarmCurrentlyActive(Intent intent) {
        boolean serviceRinging = PebbleAlarmService.getCurrentRingingAlarmId() != null;
        boolean inAppRinging = PebbleAlarmPlugin.isInAppAlarmRinging();
        boolean launchedForAlarm =
            intent != null &&
            intent.hasExtra(PebbleAlarmReceiver.EXTRA_ALARM_ID) &&
            serviceRinging;
        return serviceRinging || inAppRinging || launchedForAlarm;
    }

    public static void syncAlarmWindowState(boolean ringing) {
        MainActivity activity = activeInstance.get();
        if (activity != null) {
            activity.runOnUiThread(() -> activity.applyAlarmWindowState(ringing));
        }
    }

    @SuppressWarnings("deprecation")
    private void applyAlarmWindowState(boolean ringing) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(ringing);
            setTurnScreenOn(ringing);
        } else {
            if (ringing) {
                getWindow().addFlags(
                    WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                );
            } else {
                getWindow().clearFlags(
                    WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                );
            }
        }

        if (ringing) {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON |
                WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON
            );
        } else {
            getWindow().clearFlags(
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON |
                WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON
            );
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int keyCode = event.getKeyCode();
        boolean isSnoozeHardwareKey =
            keyCode == KeyEvent.KEYCODE_VOLUME_UP ||
            keyCode == KeyEvent.KEYCODE_VOLUME_DOWN ||
            keyCode == KeyEvent.KEYCODE_VOLUME_MUTE ||
            keyCode == KeyEvent.KEYCODE_POWER;

        if (isSnoozeHardwareKey) {
            boolean nativeRinging = PebbleAlarmService.getCurrentRingingAlarmId() != null;
            boolean inAppRinging = PebbleAlarmPlugin.isInAppAlarmRinging();

            if (event.getAction() == KeyEvent.ACTION_DOWN && (nativeRinging || inAppRinging)) {
                if (event.getRepeatCount() == 0) {
                    consumedHardwareSnoozeKey = keyCode;
                    if (nativeRinging) {
                        PebbleAlarmService.snoozeActiveAlarm(this);
                    } else {
                        PebbleAlarmPlugin.notifyInAppHardwareSnooze();
                    }
                }
                return true;
            }

            if (event.getAction() == KeyEvent.ACTION_UP && consumedHardwareSnoozeKey == keyCode) {
                consumedHardwareSnoozeKey = -1;
                return true;
            }
        }

        return super.dispatchKeyEvent(event);
    }
}
