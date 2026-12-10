import { createFileRoute } from "@tanstack/react-router";

import { SiteHeader } from "@/components/lost-found/site-header";
import { TrackingLookup } from "@/components/lost-found/tracking-lookup";

export const Route = createFileRoute("/track")({
  head: () => ({
    meta: [
      { title: "Private Report Tracking | The Lost & Found Detective" },
      { name: "description", content: "Open a campus lost-and-found case with its random report reference and private tracking token." },
      { property: "og:title", content: "Private Report Tracking | The Lost & Found Detective" },
      { property: "og:description", content: "Securely check report status, potential matches, ownership review, and recovery progress at Annamacharya College." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TrackPage,
});

function TrackPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader active="track" />
      <TrackingLookup />
    </div>
  );
}
