"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { MeetingRecorder } from "@/components/meetings/MeetingRecorder";

function MeetingsPageInner() {
  const searchParams = useSearchParams();
  const meetingId = searchParams.get("meetingId");
  return <MeetingRecorder initialMeetingId={meetingId} />;
}

export default function MeetingsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 animate-pulse">
          <div className="h-8 w-52 rounded-[10px] bg-subtle" />
          <div className="h-56 rounded-[18px] border border-hairline bg-surface" />
        </div>
      }
    >
      <MeetingsPageInner />
    </Suspense>
  );
}
