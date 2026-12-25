"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertCircle } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { PasswordField } from "@/components/auth/PasswordField";
import { PublicAuthRedirect } from "@/components/auth/PublicAuthRedirect";
import { Button } from "@/components/ui/Button";
import { createClient } from "@/lib/supabase/client";
import { checkPasswordRequirements, cn, isValidEmail } from "@/lib/utils";

export default function SignUpPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [accepted, setAccepted] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const next: Record<string, string> = {};
    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) next.fullName = "Please enter your full name.";
    else if (cleanName.length > 80) next.fullName = "Name must be 80 characters or fewer.";

    if (!cleanEmail) next.email = "Email address is required.";
    else if (!isValidEmail(cleanEmail)) next.email = "Please enter a valid email address.";

    if (!checkPasswordRequirements(password).valid) {
      next.password = "Please meet all password requirements below.";
    }
    if (!confirmPassword) next.confirmPassword = "Please confirm your password.";
    else if (confirmPassword !== password) next.confirmPassword = "Passwords do not match.";

    if (!accepted) {
      next.accepted = "Please agree to the Terms of Service and Privacy Policy.";
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!validate()) return;

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();

    setSubmitting(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: { full_name: cleanName },
        },
      });

      if (error) {
        if (error.message.toLowerCase().includes("already registered")) {
          setFormError("An account with this email already exists. Please sign in instead.");
        } else if (error.status === 429) {
          setFormError("Too many attempts. Please wait a minute and try again.");
        } else {
          setFormError(error.message);
        }
        return;
      }

      // When email confirmation is on and email already belongs to a confirmed user,
      // Supabase returns an empty identities array instead of an error.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setFormError("An account with this email already exists. Please sign in instead.");
        return;
      }

      try {
        window.sessionStorage.setItem("pebble_pending_email", cleanEmail);
        window.sessionStorage.setItem("pebble_pending_name", cleanName);
      } catch {
        // ignore storage errors
      }

      router.push(`/verify-email?email=${encodeURIComponent(cleanEmail)}`);
    } catch {
      setFormError("Something went wrong while creating your account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      asideTitle="Create your peaceful personal workspace."
      asideSubtitle="Sign up in seconds, verify your email with a quick 6-digit code, and start organizing notes, tasks, events, and reminders."
    >
      <PublicAuthRedirect />
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-[26px] sm:text-[28px] font-bold tracking-[-0.025em] text-ink">
            Create your account
          </h1>
          <p className="mt-1.5 text-[14.5px] text-ink-secondary">
            Start capturing thoughts and planning your day with Pebble.
          </p>
        </div>

        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[12px] border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-3 text-[13.5px] text-[#BE123C]"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="fullName" className="block font-heading text-[13px] font-semibold text-ink">
              Full Name
            </label>
            <input
              id="fullName"
              name="fullName"
              type="text"
              autoComplete="name"
              placeholder="Karthik Sharma"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                if (errors.fullName) setErrors((p) => ({ ...p, fullName: "" }));
              }}
              className={cn(
                "h-11 w-full rounded-[10px] border bg-surface px-3.5 text-[14.5px] text-ink placeholder:text-ink-muted transition-colors focus:outline-none focus:ring-2",
                errors.fullName
                  ? "border-[#E11D48] focus:border-[#E11D48] focus:ring-[#E11D48]/15"
                  : "border-hairline focus:border-brand focus:ring-brand/15"
              )}
            />
            {errors.fullName && <p className="text-[12.5px] font-medium text-[#E11D48]">{errors.fullName}</p>}
          </div>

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
                if (errors.email) setErrors((p) => ({ ...p, email: "" }));
              }}
              className={cn(
                "h-11 w-full rounded-[10px] border bg-surface px-3.5 text-[14.5px] text-ink placeholder:text-ink-muted transition-colors focus:outline-none focus:ring-2",
                errors.email
                  ? "border-[#E11D48] focus:border-[#E11D48] focus:ring-[#E11D48]/15"
                  : "border-hairline focus:border-brand focus:ring-brand/15"
              )}
            />
            {errors.email && <p className="text-[12.5px] font-medium text-[#E11D48]">{errors.email}</p>}
          </div>

          <PasswordField
            id="password"
            label="Password"
            value={password}
            onChange={(v) => {
              setPassword(v);
              if (errors.password) setErrors((p) => ({ ...p, password: "" }));
            }}
            placeholder="Create a strong password"
            autoComplete="new-password"
            showRequirements
            error={errors.password}
          />

          <PasswordField
            id="confirmPassword"
            label="Confirm Password"
            value={confirmPassword}
            onChange={(v) => {
              setConfirmPassword(v);
              if (errors.confirmPassword) setErrors((p) => ({ ...p, confirmPassword: "" }));
            }}
            placeholder="Re-enter your password"
            autoComplete="new-password"
            error={errors.confirmPassword}
          />

          <div className="space-y-1 pt-1">
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => {
                  setAccepted(e.target.checked);
                  if (errors.accepted) setErrors((p) => ({ ...p, accepted: "" }));
                }}
                className="mt-0.5 h-4 w-4 rounded border-border-strong accent-brand cursor-pointer"
              />
              <span className="text-[13px] leading-snug text-ink-secondary">
                I agree to Pebble&apos;s{" "}
                <Link href="/terms" target="_blank" className="font-medium text-brand hover:underline">
                  Terms of Service
                </Link>{" "}
                and{" "}
                <Link href="/privacy" target="_blank" className="font-medium text-brand hover:underline">
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
            {errors.accepted && <p className="text-[12.5px] font-medium text-[#E11D48]">{errors.accepted}</p>}
          </div>

          <Button type="submit" size="lg" loading={submitting} className="w-full mt-2">
            Create Account
          </Button>
        </form>

        <p className="text-center text-[14px] text-ink-secondary">
          Already have an account?{" "}
          <Link href="/signin" className="font-heading font-semibold text-brand hover:underline">
            Sign In
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
