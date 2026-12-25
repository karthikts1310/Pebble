"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertCircle, ArrowLeft, KeyRound, MailCheck, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/AuthShell";
import { OtpInput } from "@/components/auth/OtpInput";
import { PublicAuthRedirect } from "@/components/auth/PublicAuthRedirect";
import { Button } from "@/components/ui/Button";
import { getPublicSiteOrigin } from "@/lib/routes";
import { createClient } from "@/lib/supabase/client";
import { isValidEmail, maskEmail } from "@/lib/utils";

const COOLDOWN = 60;

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => (c <= 1 ? 0 : c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const sendReset = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      const supabase = createClient();
      const redirectTo = `${getPublicSiteOrigin()}/auth/confirm?type=recovery&next=/reset-password`;
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo,
      });
      if (resetErr) {
        if (resetErr.status === 429) {
          setError("Please wait a minute before requesting another reset email.");
        } else {
          setError(resetErr.message);
        }
        return;
      }
      setSent(true);
      setCooldown(COOLDOWN);
      toast.success("Password reset instructions sent.");
    } catch {
      setError("Unable to send reset instructions right now.");
    } finally {
      setSending(false);
    }
  };

  const verifyRecoveryOtp = async (code: string) => {
    if (code.length !== 6 || verifying) return;
    setVerifying(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: otpErr } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: code,
        type: "recovery",
      });
      if (otpErr) {
        setError("That recovery code is invalid or expired.");
        setShakeKey((k) => k + 1);
        setOtp("");
        return;
      }
      router.replace("/reset-password");
    } catch {
      setError("Unable to verify recovery code.");
    } finally {
      setVerifying(false);
    }
  };

  return (
    <AuthShell
      asideTitle="Regain access to your workspace safely."
      asideSubtitle="We'll send a reset link and recovery code to your verified email address so you can choose a new password."
    >
      <PublicAuthRedirect />
      <div className="space-y-6">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-[14px] bg-selected text-brand">
          {sent ? <MailCheck className="h-6 w-6" /> : <KeyRound className="h-6 w-6" />}
        </span>

        <div>
          <h1 className="font-heading text-[26px] sm:text-[28px] font-bold tracking-[-0.025em] text-ink">
            {sent ? "Check your inbox" : "Reset your password"}
          </h1>
          <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-secondary">
            {sent
              ? `We sent recovery instructions to ${maskEmail(email)}. Click the link in the email or enter the 6-digit recovery code below.`
              : "Enter the email address connected to your Pebble account."}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[12px] border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-3 text-[13.5px] text-[#BE123C]"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {!sent ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendReset();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <label htmlFor="reset-email" className="block font-heading text-[13px] font-semibold text-ink">
                Email Address
              </label>
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                className="h-11 w-full rounded-[10px] border border-hairline bg-surface px-3.5 text-[14.5px] text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
              />
            </div>

            <Button type="submit" size="lg" loading={sending} className="w-full">
              Send Reset Instructions
            </Button>
          </form>
        ) : (
          <div className="space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void verifyRecoveryOtp(otp);
              }}
              className="space-y-4"
            >
              <OtpInput
                value={otp}
                onChange={(val) => {
                  setOtp(val);
                  if (error) setError(null);
                }}
                onComplete={(code) => void verifyRecoveryOtp(code)}
                disabled={verifying}
                hasError={Boolean(error)}
                shakeKey={shakeKey}
              />
              <Button
                type="submit"
                size="lg"
                loading={verifying}
                disabled={otp.length !== 6}
                className="w-full"
              >
                Verify Recovery Code
              </Button>
            </form>

            <div className="flex items-center justify-between text-[13.5px]">
              <button
                type="button"
                onClick={() => void sendReset()}
                disabled={cooldown > 0 || sending}
                className="inline-flex items-center gap-1.5 font-heading font-semibold text-brand disabled:text-ink-muted disabled:cursor-not-allowed hover:underline cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${sending ? "animate-spin" : ""}`} />
                {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend email"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSent(false);
                  setOtp("");
                  setError(null);
                }}
                className="font-medium text-ink-secondary hover:text-ink cursor-pointer"
              >
                Use another email
              </button>
            </div>
          </div>
        )}

        <div className="pt-1">
          <Link
            href="/signin"
            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ink-secondary hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Sign In
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}
