"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowLeft, MailCheck, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/AuthShell";
import { OtpInput } from "@/components/auth/OtpInput";
import { PublicAuthRedirect } from "@/components/auth/PublicAuthRedirect";
import { Button } from "@/components/ui/Button";
import { identityFromUser, savePersistedAuthIdentity } from "@/lib/auth-persistence";
import { createClient } from "@/lib/supabase/client";
import { getBrowserTimezone, maskEmail } from "@/lib/utils";

const RESEND_COOLDOWN = 60;

function VerifyEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramEmail = searchParams.get("email")?.trim().toLowerCase() ?? "";
  const [storedEmail] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    try {
      return window.sessionStorage.getItem("pebble_pending_email") ?? "";
    } catch {
      return "";
    }
  });
  const email = paramEmail || storedEmail;
  const [otp, setOtp] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const verifyLockRef = useRef(false);

  useEffect(() => {
    if (!paramEmail) return;
    try {
      window.sessionStorage.setItem("pebble_pending_email", paramEmail);
    } catch {
      // ignore
    }
  }, [paramEmail]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const verifyCode = useCallback(
    async (code: string) => {
      if (!email || code.length !== 6 || verifyLockRef.current) return;
      verifyLockRef.current = true;
      setVerifying(true);
      setError(null);

      try {
        const supabase = createClient();
        const { data, error: verifyErr } = await supabase.auth.verifyOtp({
          email,
          token: code,
          type: "email",
        });

        if (verifyErr) {
          setError("That verification code is invalid or expired. Please try again or request a new code.");
          setShakeKey((k) => k + 1);
          setOtp("");
          return;
        }

        // Ensure initial profile row has the user's detected timezone and name
        if (data.user) {
          savePersistedAuthIdentity(identityFromUser(data.user));
          let pendingName = "";
          try {
            pendingName = window.sessionStorage.getItem("pebble_pending_name") || "";
            window.sessionStorage.removeItem("pebble_pending_email");
            window.sessionStorage.removeItem("pebble_pending_name");
            window.sessionStorage.setItem("pebble_welcome_toast", "1");
          } catch {
            // ignore
          }
          const fullName =
            pendingName ||
            (typeof data.user.user_metadata?.full_name === "string"
              ? data.user.user_metadata.full_name
              : "");

          await supabase.from("profiles").upsert(
            {
              id: data.user.id,
              full_name: fullName,
              timezone: getBrowserTimezone(),
              updated_at: new Date().toISOString(),
            },
            { onConflict: "id" }
          );
        }

        router.replace("/home");
        router.refresh();
      } catch {
        setError("Unable to verify right now. Please check your connection and try again.");
        setShakeKey((k) => k + 1);
      } finally {
        verifyLockRef.current = false;
        setVerifying(false);
      }
    },
    [email, router]
  );

  const handleResend = async () => {
    if (!email || cooldown > 0 || resending) return;
    setResending(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: resendErr } = await supabase.auth.resend({
        type: "signup",
        email,
      });
      if (resendErr) {
        if (resendErr.status === 429) {
          setError("Please wait a moment before requesting another code.");
        } else {
          setError(resendErr.message);
        }
        return;
      }
      setCooldown(RESEND_COOLDOWN);
      setOtp("");
      toast.success("A new 6-digit verification code has been sent.");
    } catch {
      setError("Could not resend the code right now. Please try again.");
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthShell
      asideTitle="Just one quick step to unlock your workspace."
      asideSubtitle="Enter the 6-digit verification code from your inbox to confirm your email and step right into Pebble."
    >
      <PublicAuthRedirect />
      <div className="space-y-6">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-[14px] bg-selected text-brand">
          <MailCheck className="h-6 w-6" />
        </span>

        <div>
          <h1 className="font-heading text-[26px] sm:text-[28px] font-bold tracking-[-0.025em] text-ink">
            Verify your email
          </h1>
          <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-secondary">
            We&apos;ve sent a verification code to your email address. Enter the code below to verify your account.
          </p>
          {email ? (
            <div className="mt-3 inline-flex flex-wrap items-center gap-2 rounded-full border border-hairline bg-subtle px-3.5 py-1.5 text-[13px]">
              <span className="font-mono font-medium text-ink">{maskEmail(email)}</span>
              <span className="text-ink-muted">·</span>
              <Link href="/signup" className="font-heading font-semibold text-brand hover:underline">
                Change email
              </Link>
            </div>
          ) : (
            <div className="mt-3 rounded-[12px] border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-[13px] text-[#92400E]">
              No pending email found.{" "}
              <Link href="/signup" className="font-semibold underline">
                Return to Sign Up
              </Link>
              .
            </div>
          )}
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

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verifyCode(otp);
          }}
          className="space-y-5"
        >
          <OtpInput
            value={otp}
            onChange={(val) => {
              setOtp(val);
              if (error) setError(null);
            }}
            onComplete={(code) => {
              void verifyCode(code);
            }}
            disabled={verifying || !email}
            hasError={Boolean(error)}
            shakeKey={shakeKey}
          />

          <Button
            type="submit"
            size="lg"
            loading={verifying}
            disabled={!email || otp.length !== 6}
            className="w-full"
          >
            Verify &amp; Continue
          </Button>
        </form>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1 text-[13.5px]">
          <button
            type="button"
            onClick={() => void handleResend()}
            disabled={!email || cooldown > 0 || resending}
            className="inline-flex items-center gap-1.5 font-heading font-semibold text-brand disabled:text-ink-muted disabled:cursor-not-allowed hover:underline cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${resending ? "animate-spin" : ""}`} />
            {cooldown > 0 ? `Resend OTP in ${cooldown}s` : "Resend OTP"}
          </button>

          <Link
            href="/signup"
            className="inline-flex items-center gap-1.5 font-medium text-ink-secondary hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sign Up
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh flex items-center justify-center bg-canvas text-ink-muted text-[14px] pt-[var(--pebble-safe-top)] pb-[var(--pebble-safe-bottom)]">
          Loading verification...
        </div>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
