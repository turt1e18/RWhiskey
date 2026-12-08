"use client";

import { useParams } from "next/navigation";
import Editor from "../../_wiki/Editor";

export default function AdminWikiEditPage() {
  const { id } = useParams<{ id: string }>();
  const n = Number(id);
  // A non-numeric id would only 404 at the BE; treat it the same way here.
  return <Editor key={id} id={Number.isSafeInteger(n) && n > 0 ? n : -1} />;
}
