import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (!claims?.sub) {
    redirect("/signin?next=/home");
  }

  const email = typeof claims.email === "string" ? claims.email : null;
  const userMeta = claims.user_metadata as Record<string, unknown> | undefined;
  const fullName =
    typeof userMeta?.full_name === "string" ? userMeta.full_name : "";

  return (
    <WorkspaceShell userId={claims.sub} userEmail={email} fallbackFullName={fullName}>
      {children}
    </WorkspaceShell>
  );
}
