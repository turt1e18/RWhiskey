import "@/app/wiki/wiki.css";

// Admin wiki screens reuse the public wiki styles so the preview looks exactly like the published page.
export default function AdminWikiLayout({ children }: { children: React.ReactNode }) {
  return children;
}
