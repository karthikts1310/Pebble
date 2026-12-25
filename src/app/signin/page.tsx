"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AlertCircle } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { PasswordField } from "@/components/auth/PasswordField";
import { PublicAuthRedirect } from "@/components/auth/PublicAuthRedirect";
import { Button } from "@/components/ui/Button";
import { identityFromUser, savePersistedAuthIdentity } from "@/lib/auth-persistence";
import { createClient } from "@/lib/supabase/client";
import { cn, isValidEmail, sanitizeNextPath } from "@/lib/utils";

function SignInContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"), "/home");
  const initialError = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(initialError);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNeedsVerification(false);

    const cleanEmail = email.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createClient();
      const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (signInErr) {
        if (signInErr.message.toLowerCase().includes("email not confirmed")) {
          setNeedsVerification(true);
          setError("Please verify your email address before signing in.");
        } else if (signInErr.message.toLowerCase().includes("invalid login credentials")) {
          setError("Incorrect email or password. Please try again.");
        } else {
          setError(signInErr.message);
        }
        return;
      }

      if (signInData.user) {
        savePersistedAuthIdentity(identityFromUser(signInData.user));
      }

      router.replace(nextPath);
      router.refresh();
    } catch {
      setError("Unable to sign in right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyRedirect = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return;
    setSendingVerify(true);
    try {
      const supabase = createClient();
      await supabase.auth.resend({ type: "signup", email: cleanEmail });
      try {
        window.sessionStorage.setItem("pebble_pending_email", cleanEmail);
      } catch {
        // ignore
      }
      router.push(`/verify-email?email=${encodeURIComponent(cleanEmail)}`);
    } finally {
      setSendingVerify(false);
    }
  };

  return (
    <AuthShell
      asideTitle="Welcome back to your calm space."
      asideSubtitle="Pick up right where you left off — your notes, tasks, schedule, and reminders are synced and ready."
    >
      <PublicAuthRedirect />
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-[26px] sm:text-[28px] font-bold tracking-[-0.025em] text-ink">
            Sign in to Pebble
          </h1>
          <p className="mt-1.5 text-[14.5px] text-ink-secondary">
            Enter your email and password to open your workspace.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded-[12px] border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-3 text-[13.5px] text-[#BE123C]"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            {needsVerification && (
              <Button
                variant="secondary"
                size="sm"
                loading={sendingVerify}
                onClick={() => void handleVerifyRedirect()}
                className="self-start border-[#FECDD3] text-[#BE123C] hover:bg-white"
              >
                Send verification code
              </Button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="email" className="block font-heading text-[13px] font-semibold text-ink">
              Email Address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError(null);
              }}
              className={cn(
                "h-11 w-full rounded-[10px] border border-hairline bg-surface px-3.5 text-[14.5px] text-ink placeholder:text-ink-muted transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
              )}
            />
          </div>

          <div className="space-y-1">
            <PasswordField
              id="password"
              label="Password"
              value={password}
              onChange={(v) => {
                setPassword(v);
                if (error) setError(null);
              }}
              placeholder="Enter your password"
              autoComplete="current-password"
            />
            <div className="flex justify-end pt-1">
              <Link
                href="/forgot-password"
                className="text-[13px] font-medium text-brand hover:underline"
              >
                Forgot password?
              </Link>
            </div>
          </div>

          <Button type="submit" size="lg" loading={submitting} className="w-full">
            Sign In
          </Button>
        </form>

        <p className="text-center text-[14px] text-ink-secondary">
          Don&apos;t have an account?{" "}
          <Link href="/signup" className="font-heading font-semibold text-brand hover:underline">
            Get Started
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}

export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh flex items-center justify-center bg-canvas text-ink-muted text-[14px] pt-[var(--pebble-safe-top)] pb-[var(--pebble-safe-bottom)]">
          Loading sign in...
        </div>
      }
    >
      <SignInContent />
    </Suspense>
  );
}
