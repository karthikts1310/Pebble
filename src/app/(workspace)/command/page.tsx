"use client";

import { useRouter } from "next/navigation";
import { CommandWorkspace } from "@/components/command/CommandWorkspace";
import { useWorkspaceStore } from "@/store/workspace";

export default function CommandPage() {
  const router = useRouter();
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const setCommandPanelMode = useWorkspaceStore((s) => s.setCommandPanelMode);

  return (
    <CommandWorkspace
      key={activeWorkspaceId ?? "none"}
      layout="expanded"
      onClose={() => {
        setCommandPanelMode("closed");
        router.push("/home");
      }}
      onRestoreRail={() => {
        setCommandPanelMode("rail");
        router.push("/home");
      }}
    />
  );
}
