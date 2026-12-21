"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertCircle, Lock } from "lucide-react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/AuthShell";
import { PasswordField } from "@/components/auth/PasswordField";
import { Button } from "@/components/ui/Button";
import { createClient } from "@/lib/supabase/client";
import { checkPasswordRequirements } from "@/lib/utils";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getClaims().then(({ data }) => {
      setHasSession(Boolean(data?.claims?.sub));
      setChecking(false);
    });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!checkPasswordRequirements(password).valid) {
      setError("Please meet all password requirements.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr) {
        setError(updateErr.message);
        return;
      }
      toast.success("Your password has been updated.");
      router.replace("/home");
      router.refresh();
    } catch {
      setError("Unable to update password right now.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell
      asideTitle="Choose a strong new password."
      asideSubtitle="Once updated, you'll be taken straight back to your Pebble workspace."
    >
      <div className="space-y-6">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-[14px] bg-selected text-brand">
          <Lock className="h-6 w-6" />
        </span>

        <div>
          <h1 className="font-heading text-[26px] sm:text-[28px] font-bold tracking-[-0.025em] text-ink">
            Set a new password
          </h1>
          <p className="mt-1.5 text-[14.5px] text-ink-secondary">
            Pick a secure password you haven&apos;t used elsewhere.
          </p>
        </div>

        {checking ? (
          <p className="text-[14px] text-ink-muted">Checking recovery session...</p>
        ) : !hasSession ? (
          <div className="space-y-4 rounded-[14px] border border-[#FDE68A] bg-[#FFFBEB] p-4 text-[13.5px] text-[#92400E]">
            <p>Your password reset session has expired or is missing.</p>
            <Link
              href="/forgot-password"
              className="inline-flex h-9 items-center justify-center rounded-[9px] bg-brand px-4 font-heading text-[13px] font-semibold text-white hover:bg-brand-hover"
            >
              Request new reset link
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[12px] border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-3 text-[13.5px] text-[#BE123C]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <PasswordField
              id="new-password"
              label="New Password"
              value={password}
              onChange={setPassword}
              autoComplete="new-password"
              placeholder="Create a new password"
              showRequirements
            />
            <PasswordField
              id="confirm-new-password"
              label="Confirm New Password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              autoComplete="new-password"
              placeholder="Confirm new password"
            />
            <Button type="submit" size="lg" loading={saving} className="w-full">
              Update Password
            </Button>
          </form>
        )}
      </div>
    </AuthShell>
  );
}
