import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  Archive,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  Check,
  CircleAlert,
  ClipboardCheck,
  Image as ImageIcon,
  LoaderCircle,
  LogOut,
  MapPin,
  Search,
  ShieldCheck,
  UserRound,
} from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import {
  addCampusLocation,
  createOwnershipVerification,
  loadAdminOverview,
  reviewOwnershipVerification,
  scheduleRecoveryHandover,
  setCampusLocationActive,
  updateAdminProfile,
  updateReportReviewStatus,
} from "@/lib/admin.functions";

type AdminSnapshot = Awaited<ReturnType<typeof loadAdminOverview>>;
type AdminReport = AdminSnapshot["reports"][number];
type AdminMatch = AdminSnapshot["matches"][number];
type AdminVerification = AdminSnapshot["verifications"][number];
type AdminLocation = AdminSnapshot["locations"][number];

const reportActions = [
  { value: "open", label: "Mark open" },
  { value: "needs_review", label: "Needs review" },
  { value: "disputed", label: "Mark disputed" },
  { value: "suspicious", label: "Flag suspicious" },
  { value: "withdrawn", label: "Withdraw report" },
] as const;

export function AdminPortal() {
  const loadOverview = useServerFn(loadAdminOverview);
  const saveProfile = useServerFn(updateAdminProfile);
  const changeReportStatus = useServerFn(updateReportReviewStatus);
  const startVerification = useServerFn(createOwnershipVerification);
  const reviewVerification = useServerFn(reviewOwnershipVerification);
  const scheduleHandover = useServerFn(scheduleRecoveryHandover);
  const addLocation = useServerFn(addCampusLocation);
  const setLocationActive = useServerFn(setCampusLocationActive);

  const [dashboard, setDashboard] = useState<AdminSnapshot | null>(null);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profileName, setProfileName] = useState("");
  const [profileAvatar, setProfileAvatar] = useState("");
  const [search, setSearch] = useState("");
  const [locationName, setLocationName] = useState("");
  const [locationBuilding, setLocationBuilding] = useState("");
  const [locationDetails, setLocationDetails] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session || !active) return;
      try {
        const overview = await loadOverview();
        if (!active) return;
        setDashboard(overview);
        setProfileName(overview.profile.full_name);
        setProfileAvatar(overview.profile.avatar_url ?? "");
        const firstReport = overview.reports[0];
        if (firstReport) setSelectedReportId(firstReport.id);
      } catch {
        await supabase.auth.signOut();
      }
    });
    return () => {
      active = false;
    };
  }, [loadOverview]);

  const visibleReports = useMemo(() => {
    if (!dashboard) return [];
    const query = search.trim().toLowerCase();
    if (!query) return dashboard.reports;
    return dashboard.reports.filter((report) =>
      [report.reference, report.report_type, report.category, report.object_type, report.location_text, report.status]
        .some((value) => value.toLowerCase().includes(query)),
    );
  }, [dashboard, search]);

  const selectedReport = dashboard?.reports.find((report) => report.id === selectedReportId) ?? null;

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setIsBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setIsBusy(false);
      setErrorMessage("The sign-in details could not be verified.");
      return;
    }

    try {
      const overview = await loadOverview();
      setDashboard(overview);
      setProfileName(overview.profile.full_name);
      setProfileAvatar(overview.profile.avatar_url ?? "");
      const firstReport = overview.reports[0];
      if (firstReport) setSelectedReportId(firstReport.id);
      setPassword("");
    } catch (error) {
      await supabase.auth.signOut();
      setErrorMessage(error instanceof Error ? error.message : "This account does not have an approved campus role.");
    } finally {
      setIsBusy(false);
    }
  }

  async function refreshDashboard(message?: string) {
    const overview = await loadOverview();
    setDashboard(overview);
    setProfileName(overview.profile.full_name);
    setProfileAvatar(overview.profile.avatar_url ?? "");
    setNotice(message ?? "Updated.");
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setDashboard(null);
    setPassword("");
    setErrorMessage("");
  }

  async function handleReportStatus(reportId: string, status: (typeof reportActions)[number]["value"]) {
    setErrorMessage("");
    setNotice("");
    setIsBusy(true);
    try {
      await changeReportStatus({ data: { reportId, status, note: "" } });
      await refreshDashboard("Report status updated.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The report status could not be changed.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleGenerateQuestions(matchId: string) {
    setErrorMessage("");
    setNotice("");
    setIsBusy(true);
    try {
      await startVerification({ data: { matchId } });
      await refreshDashboard("Private ownership questions created. The answer key stays hidden from claimants.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Private verification could not be started.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleVerificationReview(verificationId: string, decision: "approved" | "rejected" | "needs_review") {
    setErrorMessage("");
    setNotice("");
    setIsBusy(true);
    try {
      await reviewVerification({ data: { verificationId, decision, note: "" } });
      await refreshDashboard("Ownership review recorded.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The ownership review could not be saved.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleScheduleHandover(matchId: string) {
    setErrorMessage("");
    setNotice("");
    setIsBusy(true);
    try {
      await scheduleHandover({ data: { matchId, note: "" } });
      await refreshDashboard("Handover scheduled. Both reporters must confirm before recovery is completed.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The handover could not be scheduled.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleProfileSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setNotice("");
    setIsBusy(true);
    try {
      await saveProfile({ data: { fullName: profileName, avatarUrl: profileAvatar } });
      await refreshDashboard("Administrator profile saved.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The administrator profile could not be saved.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleLocationSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setNotice("");
    setIsBusy(true);
    try {
      await addLocation({ data: { name: locationName, building: locationBuilding, details: locationDetails } });
      setLocationName("");
      setLocationBuilding("");
      setLocationDetails("");
      await refreshDashboard("Campus location added.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The campus location could not be saved.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleLocationToggle(location: AdminLocation) {
    setErrorMessage("");
    setIsBusy(true);
    try {
      await setLocationActive({ data: { locationId: location.id, isActive: !location.is_active } });
      await refreshDashboard("Campus location updated.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The campus location could not be changed.");
    } finally {
      setIsBusy(false);
    }
  }

  if (!dashboard) {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 pb-20 pt-10 sm:px-7 lg:px-10 lg:pt-16">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-16">
          <section>
            <p className="mono-kicker">ANNAMACHARYA COLLEGE / STAFF ACCESS</p>
            <h1 className="mt-4 max-w-xl font-display text-4xl leading-tight sm:text-5xl">Campus review desk</h1>
            <p className="mt-4 max-w-xl text-base leading-7 text-muted-foreground">
              Private case access for authorized campus staff.
            </p>
            <div className="mt-10 flex items-center gap-3 border-t border-border pt-5 text-sm text-muted-foreground">
              <ShieldCheck className="size-5 text-primary" />
              Public reports never require an account.
            </div>
          </section>
          <form onSubmit={(event) => void handleSignIn(event)} className="space-y-5 border-t border-border pt-6 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <div>
              <p className="mono-kicker">AUTHORIZED STAFF ONLY</p>
              <h2 className="mt-2 font-display text-2xl">Sign in</h2>
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-email">Staff email</Label>
              <Input id="admin-email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-password">Password</Label>
              <Input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
            </div>
            {errorMessage && <p role="alert" className="text-sm leading-6 text-destructive">{errorMessage}</p>}
            <Button type="submit" size="lg" disabled={isBusy}>
              {isBusy ? <LoaderCircle className="animate-spin" /> : <ShieldCheck />}
              Continue to staff desk
            </Button>
            <p className="text-xs leading-5 text-muted-foreground">Account creation is not available here. Access is assigned by the campus administrator.</p>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-7xl px-4 pb-20 pt-8 sm:px-7 lg:px-10 lg:pt-12">
      <header className="flex flex-wrap items-end justify-between gap-5 border-b border-border pb-6">
        <div>
          <p className="mono-kicker">ANNAMACHARYA COLLEGE / {dashboard.role.toUpperCase()}</p>
          <h1 className="mt-3 font-display text-4xl leading-tight sm:text-5xl">Campus review desk</h1>
          <p className="mt-2 text-sm text-muted-foreground">{profileName || "Authorized staff"}</p>
        </div>
        <div className="flex items-center gap-3">
          <Avatar className="size-10 border border-border">
            <AvatarImage src={profileAvatar || undefined} alt="Administrator profile" />
            <AvatarFallback><UserRound className="size-4" /></AvatarFallback>
          </Avatar>
          <Button type="button" variant="outline" onClick={() => void handleSignOut()}><LogOut /> Sign out</Button>
        </div>
      </header>

      {(errorMessage || notice) && (
        <div className={`mt-5 border-l-2 px-4 py-3 text-sm leading-6 ${errorMessage ? "border-destructive bg-destructive/5 text-destructive" : "border-success bg-success/5 text-success"}`} role={errorMessage ? "alert" : "status"}>
          {errorMessage || notice}
        </div>
      )}

      <section className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Campus report totals">
        <Metric label="All reports" value={dashboard.analytics.total} icon={<Archive className="size-4" />} />
        <Metric label="Lost items" value={dashboard.analytics.lost} icon={<Search className="size-4" />} />
        <Metric label="Found items" value={dashboard.analytics.found} icon={<ImageIcon className="size-4" />} />
        <Metric label="Flagged for review" value={dashboard.analytics.suspicious} icon={<CircleAlert className="size-4" />} />
      </section>

      <Tabs defaultValue="reports" className="mt-9">
        <TabsList aria-label="Administrator areas" className="h-auto w-full flex-wrap justify-start gap-1 rounded-none border-b border-border bg-transparent p-0">
          <TabsTrigger value="reports" className="rounded-none border-b-2 border-transparent py-3 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">Reports</TabsTrigger>
          <TabsTrigger value="matches" className="rounded-none border-b-2 border-transparent py-3 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">Matches</TabsTrigger>
          <TabsTrigger value="verification" className="rounded-none border-b-2 border-transparent py-3 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">Ownership review</TabsTrigger>
          <TabsTrigger value="locations" className="rounded-none border-b-2 border-transparent py-3 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">Campus locations</TabsTrigger>
          <TabsTrigger value="profile" className="rounded-none border-b-2 border-transparent py-3 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">My profile</TabsTrigger>
          <TabsTrigger value="history" className="rounded-none border-b-2 border-transparent py-3 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">Case history</TabsTrigger>
        </TabsList>

        <TabsContent value="reports" className="mt-7">
          <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(21rem,0.82fr)] xl:gap-12">
            <section>
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
                <div>
                  <p className="mono-kicker">PRIVATE CASE QUEUE</p>
                  <h2 className="mt-2 font-display text-2xl">Latest reports</h2>
                </div>
                <div className="relative w-full max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search reference or place" aria-label="Search reports" className="pl-9" />
                </div>
              </div>
              <div className="mt-2">
                {visibleReports.map((report) => (
                  <Button
                    type="button"
                    variant="ghost"
                    key={report.id}
                    className={`h-auto w-full flex-wrap justify-between whitespace-normal rounded-none border-b border-border px-2 py-4 text-left ${selectedReportId === report.id ? "bg-secondary/60" : "bg-transparent"}`}
                    onClick={() => setSelectedReportId(report.id)}
                  >
                    <span className="min-w-0 flex-1 text-left">
                      <span className="block font-mono text-xs text-primary">{report.reference}</span>
                      <span className="mt-1 block truncate text-sm font-medium">{report.object_type} · {report.category}</span>
                      <span className="mt-1 block truncate text-xs text-muted-foreground">{report.location_text} · {formatDate(report.created_at)}</span>
                    </span>
                    <Badge variant={report.status === "suspicious" ? "destructive" : "secondary"}>{report.status.replaceAll("_", " ")}</Badge>
                  </Button>
                ))}
                {visibleReports.length === 0 && <p className="py-8 text-sm text-muted-foreground">No reports match that search.</p>}
              </div>
            </section>

            <section className="min-w-0 border-t border-border pt-6 xl:border-l xl:border-t-0 xl:pl-8 xl:pt-0">
              {selectedReport ? (
                <ReportDetail
                  report={selectedReport}
                  images={dashboard.images.filter((image) => image.reportId === selectedReport.id)}
                  isBusy={isBusy}
                  onChangeStatus={(status) => void handleReportStatus(selectedReport.id, status)}
                />
              ) : (
                <div className="flex min-h-52 items-center justify-center text-sm text-muted-foreground">Select a report to review.</div>
              )}
            </section>
          </div>
        </TabsContent>

        <TabsContent value="matches" className="mt-7 space-y-5">
          <SectionHeading eyebrow="AI RANKING / HUMAN REVIEW" title="Candidate matches" />
          {dashboard.matches.length === 0 ? (
            <p className="border-t border-border py-5 text-sm text-muted-foreground">No candidate matches have been recorded.</p>
          ) : dashboard.matches.map((match) => (
            <MatchRow
              key={match.id}
              match={match}
              lostReport={findReport(dashboard.reports, match.lost_report_id)}
              foundReport={findReport(dashboard.reports, match.found_report_id)}
              isBusy={isBusy}
              onGenerate={() => void handleGenerateQuestions(match.id)}
              onSchedule={() => void handleScheduleHandover(match.id)}
            />
          ))}
        </TabsContent>

        <TabsContent value="verification" className="mt-7 space-y-5">
          <SectionHeading eyebrow="PRIVATE EVIDENCE / STAFF DECISION REQUIRED" title="Ownership review" />
          {dashboard.verifications.length === 0 ? (
            <p className="border-t border-border py-5 text-sm text-muted-foreground">No ownership reviews have been created.</p>
          ) : dashboard.verifications.map((verification) => (
            <VerificationRow key={verification.id} verification={verification} isBusy={isBusy} onDecision={(decision) => void handleVerificationReview(verification.id, decision)} />
          ))}
        </TabsContent>

        <TabsContent value="locations" className="mt-7">
          <div className="grid gap-9 lg:grid-cols-[minmax(20rem,0.8fr)_minmax(0,1.2fr)] lg:gap-14">
            <form onSubmit={(event) => void handleLocationSave(event)} className="space-y-4">
              <SectionHeading eyebrow="CAMPUS DIRECTORY" title="Add a location" />
              <div className="space-y-2"><Label htmlFor="location-name">Location name</Label><Input id="location-name" value={locationName} onChange={(event) => setLocationName(event.target.value)} maxLength={100} required /></div>
              <div className="space-y-2"><Label htmlFor="location-building">Building</Label><Input id="location-building" value={locationBuilding} onChange={(event) => setLocationBuilding(event.target.value)} maxLength={120} /></div>
              <div className="space-y-2"><Label htmlFor="location-details">Details</Label><Textarea id="location-details" value={locationDetails} onChange={(event) => setLocationDetails(event.target.value)} maxLength={300} rows={3} /></div>
              <Button type="submit" disabled={isBusy}><Building2 /> Save location</Button>
            </form>
            <section>
              <SectionHeading eyebrow="MANAGED LOCATIONS" title="Campus places" />
              <div className="mt-4">
                {dashboard.locations.map((location) => <LocationRow key={location.id} location={location} isBusy={isBusy} onToggle={() => void handleLocationToggle(location)} />)}
                {dashboard.locations.length === 0 && <p className="border-t border-border py-5 text-sm text-muted-foreground">No campus locations have been added.</p>}
              </div>
            </section>
          </div>
        </TabsContent>

        <TabsContent value="profile" className="mt-7 max-w-2xl">
          <form onSubmit={(event) => void handleProfileSave(event)} className="space-y-5">
            <SectionHeading eyebrow="STAFF IDENTITY" title="Administrator profile" />
            <div className="space-y-2"><Label htmlFor="profile-name">Display name</Label><Input id="profile-name" value={profileName} onChange={(event) => setProfileName(event.target.value)} maxLength={100} required /></div>
            <div className="space-y-2"><Label htmlFor="profile-avatar">Photo URL (optional)</Label><Input id="profile-avatar" type="url" value={profileAvatar} onChange={(event) => setProfileAvatar(event.target.value)} maxLength={600} placeholder="https://…" /></div>
            <p className="text-xs leading-5 text-muted-foreground">Access roles are managed separately from profile details.</p>
            <Button type="submit" disabled={isBusy}><UserRound /> Save profile</Button>
          </form>
        </TabsContent>

        <TabsContent value="history" className="mt-7">
          <SectionHeading eyebrow="AUDIT TRAIL" title="Recent case activity" />
          <div className="mt-4">
            {dashboard.events.map((event) => {
              const report = findReport(dashboard.reports, event.report_id);
              return (
                <div key={event.id} className="grid gap-2 border-b border-border py-4 sm:grid-cols-[10rem_minmax(0,1fr)_10rem]">
                  <span className="font-mono text-xs text-muted-foreground">{formatDate(event.created_at)}</span>
                  <span className="text-sm"><strong>{event.event_type.replaceAll("_", " ")}</strong>{report ? ` · ${report.reference}` : ""}</span>
                  <span className="text-xs text-muted-foreground">{event.actor_role.replaceAll("_", " ")}</span>
                </div>
              );
            })}
            {dashboard.events.length === 0 && <p className="border-t border-border py-5 text-sm text-muted-foreground">No case activity has been recorded.</p>}
          </div>
        </TabsContent>
      </Tabs>
    </main>
  );
}

function Metric({ label, value, icon }: { label: string; value: number; icon: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-y border-border py-4">
      <div><p className="mono-kicker">{label}</p><p className="mt-2 font-display text-3xl">{value.toLocaleString()}</p></div>
      <span className="flex size-9 items-center justify-center rounded-full bg-secondary text-primary">{icon}</span>
    </div>
  );
}

function SectionHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return <div className="border-b border-border pb-4"><p className="mono-kicker">{eyebrow}</p><h2 className="mt-2 font-display text-2xl">{title}</h2></div>;
}

function ReportDetail({
  report,
  images,
  isBusy,
  onChangeStatus,
}: {
  report: AdminReport;
  images: AdminSnapshot["images"];
  isBusy: boolean;
  onChangeStatus: (status: (typeof reportActions)[number]["value"]) => void;
}) {
  const fingerprint = objectRecord(report.visual_fingerprint);
  const conflicts = stringArray(fingerprint["observation_conflicts"]);
  return (
    <div>
      <p className="mono-kicker">{report.reference} / {report.report_type.toUpperCase()}</p>
      <h2 className="mt-2 font-display text-2xl">{report.object_type}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{report.category} · {report.status.replaceAll("_", " ")}</p>

      <div className="mt-5 space-y-4 border-y border-border py-5">
        <p className="text-sm leading-6">{report.description}</p>
        <p className="flex items-start gap-2 text-sm text-muted-foreground"><MapPin className="mt-1 size-4 shrink-0" />{report.location_text}</p>
        {report.reporter_email && <p className="text-sm">Private email: <span className="font-medium">{report.reporter_email}</span></p>}
        {report.reporter_phone && <p className="text-sm">Private phone: <span className="font-medium">{report.reporter_phone}</span></p>}
        {report.finder_private_details && (
          <div className="border-l-2 border-signal pl-3">
            <p className="mono-kicker">FINDER-ONLY CLUE</p>
            <p className="mt-2 text-sm leading-6">{report.finder_private_details}</p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 py-5">
        <DetailValue label="Brand" value={report.brand} />
        <DetailValue label="Model" value={report.model} />
        <DetailValue label="Color" value={report.primary_color} />
        <DetailValue label="Material" value={report.material} />
      </div>

      {images.length > 0 && (
        <div className="border-t border-border py-5">
          <h3 className="font-display text-xl">Evidence photographs</h3>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {images.map((image) => (
              <figure key={image.id}>
                {image.photoUrl ? <img src={image.photoUrl} alt={`${image.viewLabel.replace("_", " ")} evidence`} className="aspect-[4/3] w-full rounded-sm object-cover" /> : <div className="aspect-[4/3] bg-muted" />}
                <figcaption className="mt-2 text-xs capitalize text-muted-foreground">{image.viewLabel.replace("_", " ")} · {image.analysisStatus}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}

      {conflicts.length > 0 && <p className="border-l-2 border-warning px-3 py-2 text-sm">Conflicting visual observations: {conflicts.join(" ")}</p>}
      <div className="mt-5 border-t border-border pt-5">
        <p className="mono-kicker">REPORT STATUS</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {reportActions.map((action) => (
            <Button key={action.value} type="button" variant={report.status === action.value ? "default" : "outline"} size="sm" disabled={isBusy} onClick={() => onChangeStatus(action.value)}>{action.label}</Button>
          ))}
        </div>
      </div>
    </div>
  );
}

function DetailValue({ label, value }: { label: string; value: string | null }) {
  return <div><p className="mono-kicker">{label}</p><p className="mt-1 text-sm">{value || "Not supplied"}</p></div>;
}

function MatchRow({
  match,
  lostReport,
  foundReport,
  isBusy,
  onGenerate,
  onSchedule,
}: {
  match: AdminMatch;
  lostReport: AdminReport | undefined;
  foundReport: AdminReport | undefined;
  isBusy: boolean;
  onGenerate: () => void;
  onSchedule: () => void;
}) {
  return (
    <article className="grid gap-5 border-b border-border pb-5 lg:grid-cols-[minmax(0,1fr)_15rem]">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant="secondary">{Math.round(match.overall_score ?? 0)} / 100</Badge>
          <span className="font-mono text-xs text-muted-foreground">{match.review_status.replaceAll("_", " ")}</span>
        </div>
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <div><p className="mono-kicker">LOST REPORT</p><p className="mt-1 text-sm font-medium">{lostReport?.reference ?? "Unavailable"} · {lostReport?.object_type ?? "Item"}</p></div>
          <div><p className="mono-kicker">FOUND REPORT</p><p className="mt-1 text-sm font-medium">{foundReport?.reference ?? "Unavailable"} · {foundReport?.object_type ?? "Item"}</p></div>
        </div>
        <p className="mt-4 max-w-3xl text-sm leading-6">{match.explanation}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <EvidenceList label="Agreements" values={match.matching_characteristics} />
          <EvidenceList label="Conflicts" values={match.contradictory_characteristics} />
          <EvidenceList label="Missing" values={match.missing_evidence} />
        </div>
      </div>
      <div className="flex flex-col items-start gap-2 border-t border-border pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
        {(match.review_status === "pending" || match.review_status === "needs_review") && (
          <Button type="button" variant="outline" size="sm" disabled={isBusy} onClick={onGenerate}><ShieldCheck /> Generate private questions</Button>
        )}
        {match.review_status === "handover_ready" && (
          <Button type="button" size="sm" disabled={isBusy} onClick={onSchedule}><ClipboardCheck /> Schedule recovery</Button>
        )}
        {match.review_status === "handover_scheduled" && <p className="text-sm text-muted-foreground">Waiting for both parties to confirm.</p>}
        {match.review_status === "recovered" && <p className="text-sm text-success">Recovery confirmed by both parties.</p>}
      </div>
    </article>
  );
}

function EvidenceList({ label, values }: { label: string; values: string[] }) {
  return (
    <div>
      <p className="mono-kicker">{label}</p>
      <ul className="mt-2 space-y-1 text-xs leading-5 text-muted-foreground">
        {values.length > 0 ? values.map((value, index) => <li key={`${label}-${index}`}>{value}</li>) : <li>None recorded</li>}
      </ul>
    </div>
  );
}

function VerificationRow({
  verification,
  isBusy,
  onDecision,
}: {
  verification: AdminVerification;
  isBusy: boolean;
  onDecision: (decision: "approved" | "rejected" | "needs_review") => void;
}) {
  const questions = stringArray(verification.questions);
  const expectedAnswers = stringArray(verification.expected_answers);
  const submittedAnswers = stringArray(verification.submitted_answers);
  const assessments = objectArray(verification.assessment);
  return (
    <article className="border-b border-border pb-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="font-mono text-xs text-primary">{verification.id.slice(0, 8).toUpperCase()}</p><p className="mt-1 text-sm font-medium">{verification.status.replaceAll("_", " ")}</p></div>
        <Badge variant={verification.status === "pending_admin_review" ? "default" : "secondary"}>Staff review</Badge>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {questions.map((question, index) => (
          <div key={`${verification.id}-${index}`} className="border-l border-border pl-3">
            <p className="text-sm font-medium">{question}</p>
            <p className="mt-2 text-xs text-muted-foreground">Expected: {expectedAnswers[index] ?? "Not recorded"}</p>
            <p className="mt-1 text-xs text-foreground">Submitted: {submittedAnswers[index] ?? "Waiting for claimant"}</p>
            <p className="mt-1 text-xs text-primary">AI assessment: {assessmentSupport(assessments, index)}</p>
          </div>
        ))}
      </div>
      <p className="mt-4 flex gap-2 text-xs leading-5 text-muted-foreground"><Activity className="mt-0.5 size-4 shrink-0" />AI support is only a signal; an authorized staff member must make the ownership decision.</p>
      {verification.submitted_answers && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={isBusy} onClick={() => onDecision("approved")}><BadgeCheck /> Approve</Button>
          <Button type="button" size="sm" variant="outline" disabled={isBusy} onClick={() => onDecision("needs_review")}><CircleAlert /> More review</Button>
          <Button type="button" size="sm" variant="destructive" disabled={isBusy} onClick={() => onDecision("rejected")}>Reject</Button>
        </div>
      )}
    </article>
  );
}

function LocationRow({ location, isBusy, onToggle }: { location: AdminLocation; isBusy: boolean; onToggle: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border py-4">
      <div className="flex min-w-0 items-start gap-3">
        <MapPin className="mt-1 size-4 shrink-0 text-primary" />
        <div className="min-w-0"><p className="font-medium">{location.name}</p><p className="mt-1 text-xs text-muted-foreground">{[location.building, location.details].filter(Boolean).join(" · ") || "No extra details"}</p></div>
      </div>
      <Button type="button" size="sm" variant={location.is_active ? "outline" : "secondary"} disabled={isBusy} onClick={onToggle}>{location.is_active ? "Deactivate" : "Reactivate"}</Button>
    </div>
  );
}

function objectRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function objectArray(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.map(objectRecord) : [];
}

function assessmentSupport(assessments: Array<Record<string, unknown>>, index: number): string {
  const result = assessments.find((assessment) => assessment["answer_index"] === index);
  const support = result?.["support"];
  return typeof support === "string" ? support : "Not assessed";
}

function findReport(reports: AdminSnapshot["reports"], id: string): AdminReport | undefined {
  return reports.find((report) => report.id === id);
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
