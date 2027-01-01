package com.trexasoft.pebble.alarm;

import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import com.trexasoft.pebble.R;
import org.json.JSONObject;
import java.lang.ref.WeakReference;

public class PebbleAlarmActivity extends AppCompatActivity {
    private static WeakReference<PebbleAlarmActivity> activeInstance = new WeakReference<>(null);

    private final Handler handler = new Handler(Looper.getMainLooper());
    private String alarmId;
    private int snoozeMinutes = 10;
    private int retryCount = 0;
    private int consumedHardwareSnoozeKey = -1;

    private TextView statusLabel;
    private TextView clockLabel;
    private TextView titleLabel;
    private TextView workspaceBadge;
    private TextView recurrenceLabel;
    private ProgressBar progressBar;
    private Button snoozeBtn;
    private Button dismissBtn;
    private Button quickSnoozeBtn;

    private final Runnable tickRunnable = new Runnable() {
        @Override
        public void run() {
            String ringingId = PebbleAlarmService.getCurrentRingingAlarmId();
            if (ringingId == null || ringingId.isEmpty()) {
                closeSelf();
                return;
            }
            if (!ringingId.equals(alarmId)) {
                alarmId = ringingId;
                bindAlarmDetails();
            }
            updateCountdown();
            handler.postDelayed(this, 250L);
        }
    };

    public static void closeIfOpen() {
        PebbleAlarmActivity activity = activeInstance.get();
        if (activity != null) {
            activity.runOnUiThread(activity::closeSelf);
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        applyLockScreenFlags();
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_pebble_alarm);
        activeInstance = new WeakReference<>(this);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                // Keep ringing alarm visible until Snooze or Dismiss is chosen
            }
        });

        initViews();
        resolveIntent(getIntent());
        bindAlarmDetails();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        applyLockScreenFlags();
        resolveIntent(intent);
        bindAlarmDetails();
    }

    @Override
    protected void onResume() {
        super.onResume();
        activeInstance = new WeakReference<>(this);
        applyLockScreenFlags();
        handler.removeCallbacks(tickRunnable);
        handler.post(tickRunnable);
    }

    @Override
    protected void onPause() {
        handler.removeCallbacks(tickRunnable);
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(tickRunnable);
        if (activeInstance.get() == this) {
            activeInstance = new WeakReference<>(null);
        }
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    private void applyLockScreenFlags() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            );
        }
        getWindow().addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON |
            WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON
        );
    }

    private void initViews() {
        View card = findViewById(R.id.alarm_card);
        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setColor(Color.WHITE);
        cardBg.setCornerRadius(dpToPx(24));
        cardBg.setStroke(dpToPx(1), Color.parseColor("#DDCDFB"));
        card.setBackground(cardBg);

        View badgeIcon = findViewById(R.id.alarm_icon_badge);
        GradientDrawable badgeBg = new GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            new int[] { Color.parseColor("#580CF1"), Color.parseColor("#7C3AED") }
        );
        badgeBg.setShape(GradientDrawable.OVAL);
        badgeIcon.setBackground(badgeBg);

        workspaceBadge = findViewById(R.id.alarm_workspace_badge);
        GradientDrawable wsBg = new GradientDrawable();
        wsBg.setColor(Color.parseColor("#F3EEFF"));
        wsBg.setCornerRadius(dpToPx(999));
        workspaceBadge.setBackground(wsBg);

        recurrenceLabel = findViewById(R.id.alarm_recurrence_label);
        GradientDrawable recBg = new GradientDrawable();
        recBg.setColor(Color.parseColor("#F3F1FA"));
        recBg.setCornerRadius(dpToPx(999));
        recurrenceLabel.setBackground(recBg);

        statusLabel = findViewById(R.id.alarm_status_label);
        clockLabel = findViewById(R.id.alarm_clock_label);
        titleLabel = findViewById(R.id.alarm_title_label);
        progressBar = findViewById(R.id.alarm_countdown_progress);

        snoozeBtn = findViewById(R.id.alarm_snooze_btn);
        GradientDrawable snoozeBg = new GradientDrawable();
        snoozeBg.setColor(Color.parseColor("#F3F1FA"));
        snoozeBg.setCornerRadius(dpToPx(14));
        snoozeBg.setStroke(dpToPx(1), Color.parseColor("#E4DFF2"));
        snoozeBtn.setBackground(snoozeBg);

        dismissBtn = findViewById(R.id.alarm_dismiss_btn);
        GradientDrawable dismissBg = new GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            new int[] { Color.parseColor("#580CF1"), Color.parseColor("#6D28D9") }
        );
        dismissBg.setCornerRadius(dpToPx(14));
        dismissBtn.setBackground(dismissBg);

        quickSnoozeBtn = findViewById(R.id.alarm_quick_snooze_btn);

        snoozeBtn.setOnClickListener(v -> {
            if (alarmId != null && !alarmId.isEmpty()) {
                PebbleAlarmReceiver.performSnooze(this, alarmId, snoozeMinutes);
            }
            closeSelf();
        });

        dismissBtn.setOnClickListener(v -> {
            if (alarmId != null && !alarmId.isEmpty()) {
                PebbleAlarmReceiver.performDismiss(this, alarmId);
            }
            closeSelf();
        });

        quickSnoozeBtn.setOnClickListener(v -> {
            if (alarmId != null && !alarmId.isEmpty()) {
                PebbleAlarmReceiver.performSnooze(this, alarmId, 5);
            }
            closeSelf();
        });
    }

    private void resolveIntent(Intent intent) {
        String fromIntent = intent != null ? intent.getStringExtra(PebbleAlarmReceiver.EXTRA_ALARM_ID) : null;
        if (fromIntent != null && !fromIntent.isEmpty()) {
            alarmId = fromIntent;
        } else {
            alarmId = PebbleAlarmService.getCurrentRingingAlarmId();
        }
    }

    private void bindAlarmDetails() {
        if (alarmId == null || alarmId.isEmpty()) {
            closeSelf();
            return;
        }

        JSONObject alarm = PebbleAlarmStore.findAlarm(this, alarmId);
        if (alarm == null) {
            closeSelf();
            return;
        }

        String title = alarm.optString("title", "Alarm");
        String wsName = alarm.optString("workspaceName", "");
        String clock = alarm.optString("clockLabel", "");
        String recurrence = alarm.optString("recurrenceLabel", "Alarm");
        snoozeMinutes = Math.max(1, alarm.optInt("snoozeMinutes", 10));
        retryCount = Math.max(0, alarm.optInt("retryCount", 0));

        titleLabel.setText(title.isEmpty() ? "Alarm" : title);
        if (clock.isEmpty()) {
            clockLabel.setVisibility(View.GONE);
        } else {
            clockLabel.setVisibility(View.VISIBLE);
            clockLabel.setText(clock);
        }

        if (wsName.isEmpty()) {
            workspaceBadge.setVisibility(View.GONE);
        } else {
            workspaceBadge.setVisibility(View.VISIBLE);
            workspaceBadge.setText(wsName);
        }

        recurrenceLabel.setText(recurrence.isEmpty() ? "Alarm" : recurrence);
        snoozeBtn.setText("Snooze " + snoozeMinutes + "m");
        quickSnoozeBtn.setVisibility(snoozeMinutes == 5 ? View.GONE : View.VISIBLE);

        updateCountdown();
    }

    private void updateCountdown() {
        long startedAt = PebbleAlarmService.getRingStartedAtElapsedMs();
        long durationMs = PebbleAlarmService.getRingDurationMs();
        long elapsed = startedAt > 0 ? Math.max(0L, SystemClock.elapsedRealtime() - startedAt) : 0L;
        long remainingMs = Math.max(0L, durationMs - elapsed);
        int remainingSecs = (int) Math.ceil(remainingMs / 1000.0);
        int pct = (int) Math.max(0, Math.min(100, Math.round((remainingMs * 100.0) / Math.max(1L, durationMs))));

        String retryPrefix = retryCount > 0
            ? "RETRY " + retryCount + "/" + PebbleAlarmStore.MAX_RETRIES + " · "
            : "";
        statusLabel.setText(retryPrefix + "ALARM RINGING · " + remainingSecs + "s");
        progressBar.setProgress(pct);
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
            if (event.getAction() == KeyEvent.ACTION_DOWN) {
                if (event.getRepeatCount() == 0) {
                    consumedHardwareSnoozeKey = keyCode;
                    PebbleAlarmService.snoozeActiveAlarm(this);
                    closeSelf();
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

    private void closeSelf() {
        handler.removeCallbacks(tickRunnable);
        if (!isFinishing() && !isDestroyed()) {
            finishAndRemoveTask();
        }
    }

    private int dpToPx(int dp) {
        return Math.round(dp * getResources().getDisplayMetrics().density);
    }
}
