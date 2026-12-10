import { createFileRoute } from "@tanstack/react-router";

import { ReportIntake } from "@/components/lost-found/report-intake";
import { SiteHeader } from "@/components/lost-found/site-header";

export const Route = createFileRoute("/report")({
  head: () => ({
    meta: [
      { title: "Create a Campus Item Report | The Lost & Found Detective" },
      { name: "description", content: "Create a private lost or found item report for Annamacharya College with optional labeled photographs and secure tracking." },
      { property: "og:title", content: "Create a Campus Item Report | The Lost & Found Detective" },
      { property: "og:description", content: "Report a lost or found item at Annamacharya College without creating a public account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReportPage,
});

function ReportPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader active="report" />
      <ReportIntake />
    </div>
  );
}
