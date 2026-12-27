"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  RefreshCw,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { OtpInput } from "@/components/auth/OtpInput";
import { PasswordField } from "@/components/auth/PasswordField";
import { Button } from "@/components/ui/Button";
import { getPublicSiteOrigin } from "@/lib/routes";
import { createClient } from "@/lib/supabase/client";
import { checkPasswordRequirements, maskEmail } from "@/lib/utils";

type PasswordModalStep = "verify_current" | "forgot_otp" | "set_new" | "signout_others";

const OTP_COOLDOWN = 60;

interface ChangePasswordModalProps {
  open: boolean;
  userEmail: string;
  onClose: () => void;
}

export function ChangePasswordModal({
  open,
  userEmail,
  onClose,
}: ChangePasswordModalProps) {
  if (!open) return null;
  return <ChangePasswordDialog userEmail={userEmail} onClose={onClose} />;
}

function ChangePasswordDialog({
  userEmail,
  onClose,
}: {
  userEmail: string;
  onClose: () => void;
}) {
  const [step, setStep] = useState<PasswordModalStep>("verify_current");
  const [currentPassword, setCurrentPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => (c <= 1 ? 0 : c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const handleVerifyCurrentPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      setError("Please enter your current password.");
      return;
    }
    if (!userEmail) {
      setError("Account email is unavailable.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: userEmail.trim().toLowerCase(),
        password: currentPassword,
      });
      if (signInErr) {
        setError("Current password is incorrect.");
        return;
      }
      setStep("set_new");
    } catch {
      setError("Unable to verify your current password right now.");
    } finally {
      setBusy(false);
    }
  };

  const sendRecoveryOtp = async () => {
    const cleanEmail = userEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setError("Account email is unavailable.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const redirectTo = `${getPublicSiteOrigin()}/auth/confirm?type=recovery&next=/reset-password`;
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo,
      });
      if (resetErr) {
        setError(
          resetErr.status === 429
            ? "Please wait a minute before requesting another code."
            : resetErr.message
        );
        return;
      }
      setOtpSent(true);
      setCooldown(OTP_COOLDOWN);
      toast.success("Verification code sent to your email.");
    } catch {
      setError("Unable to send verification code right now.");
    } finally {
      setBusy(false);
    }
  };

  const handleStartForgotOtp = () => {
    setError(null);
    setOtp("");
    setStep("forgot_otp");
    if (!otpSent && cooldown === 0) {
      void sendRecoveryOtp();
    }
  };

  const handleVerifyOtp = async (code: string) => {
    if (code.length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: otpErr } = await supabase.auth.verifyOtp({
        email: userEmail.trim().toLowerCase(),
        token: code,
        type: "recovery",
      });
      if (otpErr) {
        setError("That verification code is invalid or expired.");
        setShakeKey((k) => k + 1);
        setOtp("");
        return;
      }
      setStep("set_new");
    } catch {
      setError("Unable to verify the code right now.");
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!checkPasswordRequirements(newPassword).valid) {
      setError("Please meet all password requirements.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword });
      if (updateErr) {
        setError(updateErr.message);
        return;
      }
      setStep("signout_others");
    } catch {
      setError("Unable to update your password right now.");
    } finally {
      setBusy(false);
    }
  };

  const handleSignOutOtherDevices = async () => {
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: signOutErr } = await supabase.auth.signOut({ scope: "others" });
      if (signOutErr) {
        setError(signOutErr.message);
        return;
      }
      toast.success("Password updated and signed out from other devices");
      onClose();
    } catch {
      setError("Could not sign out other devices right now.");
    } finally {
      setBusy(false);
    }
  };

  const handleKeepOtherDevices = () => {
    toast.success("Password updated");
    onClose();
  };

  const HeaderIcon =
    step === "forgot_otp"
      ? MailCheck
      : step === "signout_others"
      ? CheckCircle2
      : step === "set_new"
      ? Lock
      : KeyRound;

  const title =
    step === "forgot_otp"
      ? "Verify with Email OTP"
      : step === "set_new"
      ? "Set New Password"
      : step === "signout_others"
      ? "New password has been set"
      : "Change Password";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14121F]/35 backdrop-blur-[2px] pt-[var(--pebble-safe-top)] sm:p-4"
      onClick={() => {
        if (!busy) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="w-full sm:max-w-[440px] rounded-t-[22px] sm:rounded-[20px] border border-hairline bg-surface p-5 sm:p-6 shadow-pebble space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className={
                step === "signout_others"
                  ? "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#ECFDF3] text-[#12B76A]"
                  : "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-selected text-brand"
              }
            >
              <HeaderIcon className="h-5 w-5" />
            </span>
            <div>
              <h3 className="font-heading text-[17px] font-bold text-ink leading-snug">
                {title}
              </h3>
              <p className="text-[12.5px] text-ink-secondary">
                {step === "verify_current" && "Confirm your current password to continue."}
                {step === "forgot_otp" &&
                  (otpSent
                    ? `Enter the 6-digit code sent to ${maskEmail(userEmail)}.`
                    : `Sending a verification code to ${maskEmail(userEmail)}...`)}
                {step === "set_new" && "Choose a strong new password for your account."}
                {step === "signout_others" &&
                  "Manage sessions on your other logged-in devices."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[11px] border border-[#FECDD3] bg-[#FFF1F2] px-3 py-2.5 text-[13px] text-[#BE123C]"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {step === "verify_current" && (
          <form onSubmit={handleVerifyCurrentPassword} className="space-y-4">
            <div className="space-y-1.5">
              <PasswordField
                id="cp-current-pw"
                label="Current Password"
                value={currentPassword}
                onChange={(val) => {
                  setCurrentPassword(val);
                  if (error) setError(null);
                }}
                autoComplete="current-password"
                placeholder="Enter your current password"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleStartForgotOtp}
                  disabled={busy}
                  className="text-[12px] font-semibold text-brand hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button variant="secondary" size="sm" onClick={onClose} disabled={busy}>
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                loading={busy}
                disabled={!currentPassword}
              >
                Continue
              </Button>
            </div>
          </form>
        )}

        {step === "forgot_otp" && (
          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleVerifyOtp(otp);
              }}
              className="space-y-4"
            >
              <OtpInput
                value={otp}
                onChange={(val) => {
                  setOtp(val);
                  if (error) setError(null);
                }}
                onComplete={(code) => void handleVerifyOtp(code)}
                disabled={busy}
                hasError={Boolean(error)}
                shakeKey={shakeKey}
              />

              <div className="flex items-center justify-between text-[12.5px]">
                <button
                  type="button"
                  onClick={() => void sendRecoveryOtp()}
                  disabled={cooldown > 0 || busy}
                  className="inline-flex items-center gap-1.5 font-heading font-semibold text-brand disabled:text-ink-muted disabled:cursor-not-allowed hover:underline cursor-pointer"
                >
                  <RefreshCw className={`h-3 w-3 ${busy ? "animate-spin" : ""}`} />
                  {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStep("verify_current");
                  }}
                  disabled={busy}
                  className="font-medium text-ink-secondary hover:text-ink cursor-pointer"
                >
                  Use current password
                </button>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button variant="secondary" size="sm" onClick={onClose} disabled={busy}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  loading={busy}
                  disabled={otp.length !== 6}
                >
                  Verify OTP
                </Button>
              </div>
            </form>
          </div>
        )}

        {step === "set_new" && (
          <form onSubmit={handleUpdatePassword} className="space-y-4">
            <PasswordField
              id="cp-new-pw"
              label="New Password"
              value={newPassword}
              onChange={(val) => {
                setNewPassword(val);
                if (error) setError(null);
              }}
              autoComplete="new-password"
              placeholder="Create a new password"
              showRequirements
            />
            <PasswordField
              id="cp-confirm-pw"
              label="Confirm Password"
              value={confirmPassword}
              onChange={(val) => {
                setConfirmPassword(val);
                if (error) setError(null);
              }}
              autoComplete="new-password"
              placeholder="Confirm new password"
            />
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button variant="secondary" size="sm" onClick={onClose} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" size="sm" loading={busy}>
                Update Password
              </Button>
            </div>
          </form>
        )}

        {step === "signout_others" && (
          <div className="space-y-4">
            <p className="text-[13.5px] leading-relaxed text-ink-secondary">
              Do you want to sign out your account from any other devices that are currently
              signed in?
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-1">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleKeepOtherDevices}
                disabled={busy}
              >
                Not required
              </Button>
              <Button
                size="sm"
                loading={busy}
                onClick={() => void handleSignOutOtherDevices()}
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out other devices
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
