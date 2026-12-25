import { NoteDetailRoute } from "@/components/notes/NoteDetailRoute";

export function generateStaticParams() {
  return [{ id: "new" }];
}

export default function NoteDetailPage() {
  return <NoteDetailRoute />;
}
