import { createFileRoute } from "@tanstack/react-router";

import { AdminPortal } from "@/components/lost-found/admin-portal";
import { SiteHeader } from "@/components/lost-found/site-header";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Authorized Staff Portal | The Lost & Found Detective" },
      { name: "description", content: "Protected lost-and-found review access for authorized Annamacharya College staff." },
      { property: "og:title", content: "Authorized Staff Portal | The Lost & Found Detective" },
      { property: "og:description", content: "Private case review, ownership verification, location management, and recovery coordination." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader active="admin" />
      <AdminPortal />
    </div>
  );
}
