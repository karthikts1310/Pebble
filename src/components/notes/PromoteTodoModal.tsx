"use client";

import { TodoEditorModal } from "@/components/todos/TodoEditorModal";

interface PromoteTodoModalProps {
  initialTitle: string;
  notePageId: string;
  notePageTitle: string;
  onClose: () => void;
}

export function PromoteTodoModal({
  initialTitle,
  notePageId,
  notePageTitle,
  onClose,
}: PromoteTodoModalProps) {
  return (
    <TodoEditorModal
      open
      mode="promote"
      initialTitle={initialTitle}
      initialNotePageId={notePageId}
      initialNotePageTitle={notePageTitle}
      onClose={onClose}
    />
  );
}
