"use client";

import { useRouter } from "next/navigation";
import { CommandWorkspace } from "@/components/command/CommandWorkspace";
import { useWorkspaceStore } from "@/store/workspace";

export default function CommandPage() {
  const router = useRouter();
  const setCommandPanelMode = useWorkspaceStore((s) => s.setCommandPanelMode);

  return (
    <CommandWorkspace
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
