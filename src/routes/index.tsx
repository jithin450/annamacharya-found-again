import { createFileRoute } from "@tanstack/react-router";
import { ReportIntake } from "@/components/lost-found/report-intake";
import { SiteHeader } from "@/components/lost-found/site-header";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "File a Lost or Found Report | The Lost & Found Detective" },
      { name: "description", content: "File a private lost-or-found report for Annamacharya College and securely track real item-photo evidence." },
      { property: "og:title", content: "File a Lost or Found Report | The Lost & Found Detective" },
      { property: "og:description", content: "Private campus item reporting and real multi-view photo evidence for Annamacharya College." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader active="report" />
      <ReportIntake />
    </div>
  );
}
