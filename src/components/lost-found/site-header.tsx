import { Link } from "@tanstack/react-router";
import { SearchCheck } from "lucide-react";

import { Button } from "@/components/ui/button";

export function SiteHeader({ active }: { active: "report" | "track" | "admin" }) {
  return (
    <header className="border-b border-border bg-background/95">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-7 lg:px-10">
        <Link to="/" className="flex min-w-0 items-center gap-3 text-foreground no-underline" aria-label="The Lost & Found Detective home">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <SearchCheck className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-display text-lg leading-tight sm:text-xl">The Lost & Found Detective</span>
            <span className="mono-kicker mt-1 block">ANNAMACHARYA COLLEGE</span>
          </span>
        </Link>
        <nav className="flex flex-wrap items-center gap-1" aria-label="Main navigation">
          <Button asChild variant={active === "report" ? "secondary" : "ghost"} size="sm">
            <Link to="/report">New report</Link>
          </Button>
          <Button asChild variant={active === "track" ? "secondary" : "ghost"} size="sm">
            <Link to="/track">Track a report</Link>
          </Button>
          <Button asChild variant={active === "admin" ? "secondary" : "ghost"} size="sm">
            <Link to="/admin">Staff</Link>
          </Button>
        </nav>
      </div>
    </header>
  );
}
