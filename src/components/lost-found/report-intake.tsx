import { useRef, useState, type DragEvent, type ChangeEvent, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowUpRight,
  Camera,
  Check,
  Clipboard,
  FileImage,
  ImagePlus,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { analyzeLostFoundImage, createLostFoundReport, finalizeLostFoundAnalysis } from "@/lib/reports.functions";
import {
  imageViewLabels,
  MAX_IMAGE_BYTES,
  MAX_REPORT_IMAGES,
  reportInputSchema,
  type ReportInput,
  type ReportImageInput,
} from "@/lib/lost-found-schemas";

type ReportType = "lost" | "found";
type ViewLabel = (typeof imageViewLabels)[number];
type PhotoStage = "queued" | "uploading" | "uploaded" | "analysing" | "complete" | "failed";

interface SelectedPhoto {
  clientId: string;
  file: File;
  previewUrl: string;
  viewLabel: ViewLabel;
  qualityNote: string;
}

interface UploadTicket {
  clientId: string;
  imageId: string;
  path: string;
  token: string;
  viewLabel: string;
}

interface ReportSession {
  reference: string;
  token: string;
  uploadTickets: UploadTicket[];
}

interface FingerprintSummary {
  availableAngles: string[];
  missingAngles: string[];
  imageQuality: string;
  analysisConfidence: number;
  observationConflicts: string[];
}

const fixedViews: Array<{ value: ViewLabel; label: string }> = [
  { value: "front", label: "Front" },
  { value: "back", label: "Back" },
  { value: "left", label: "Left" },
  { value: "right", label: "Right" },
  { value: "top", label: "Top" },
  { value: "bottom", label: "Bottom" },
  { value: "interior", label: "Inside" },
];

const categories = ["Electronics", "Bags", "Clothing", "Books", "Keys", "Accessories", "Other"];

export function ReportIntake() {
  const createReport = useServerFn(createLostFoundReport);
  const analyzeImage = useServerFn(analyzeLostFoundImage);
  const finalizeAnalysis = useServerFn(finalizeLostFoundAnalysis);
  const inputRef = useRef<HTMLInputElement>(null);
  const [reportType, setReportType] = useState<ReportType>("lost");
  const [category, setCategory] = useState("Electronics");
  const [objectType, setObjectType] = useState("");
  const [description, setDescription] = useState("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [primaryColor, setPrimaryColor] = useState("");
  const [distinctiveFeatures, setDistinctiveFeatures] = useState("");
  const [locationText, setLocationText] = useState("");
  const [occurredAt, setOccurredAt] = useState("");
  const [reporterEmail, setReporterEmail] = useState("");
  const [reporterPhone, setReporterPhone] = useState("");
  const [finderPrivateDetails, setFinderPrivateDetails] = useState("");
  const [photos, setPhotos] = useState<SelectedPhoto[]>([]);
  const [photoStages, setPhotoStages] = useState<Record<string, PhotoStage>>({});
  const [session, setSession] = useState<ReportSession | null>(null);
  const [fingerprint, setFingerprint] = useState<FingerprintSummary | null>(null);
  const [candidateCount, setCandidateCount] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  const setStage = (clientId: string, stage: PhotoStage) => {
    setPhotoStages((current) => ({ ...current, [clientId]: stage }));
  };

  async function addPhotoFiles(files: FileList | File[], viewLabel: ViewLabel, replace = false) {
    const accepted: SelectedPhoto[] = [];
    for (const file of Array.from(files)) {
      const contentType = supportedContentType(file);
      if (!contentType) {
        setErrorMessage("Choose a JPEG, PNG, or WebP photograph.");
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setErrorMessage("Each photograph must be 10 MB or smaller.");
        continue;
      }
      const qualityNote = await inspectImage(file);
      accepted.push({
        clientId: crypto.randomUUID(),
        file,
        previewUrl: URL.createObjectURL(file),
        viewLabel,
        qualityNote,
      });
    }

    if (accepted.length === 0) return;
    setErrorMessage("");

    setPhotos((current) => {
      const withoutReplaced = replace
        ? current.filter((photo) => {
            if (photo.viewLabel !== viewLabel) return true;
            URL.revokeObjectURL(photo.previewUrl);
            return false;
          })
        : current;
      const next = [...withoutReplaced, ...accepted];
      if (next.length > MAX_REPORT_IMAGES) {
        const keep = next.slice(0, MAX_REPORT_IMAGES);
        for (const photo of next.slice(MAX_REPORT_IMAGES)) URL.revokeObjectURL(photo.previewUrl);
        setErrorMessage(`A report can include up to ${MAX_REPORT_IMAGES} photographs.`);
        return keep;
      }
      return next;
    });
  }

  function removePhoto(photoId: string) {
    const photo = photos.find((entry) => entry.clientId === photoId);
    if (photo) URL.revokeObjectURL(photo.previewUrl);
    setPhotos((current) => current.filter((entry) => entry.clientId !== photoId));
    setPhotoStages((current) => {
      const next = { ...current };
      delete next[photoId];
      return next;
    });
  }

  function onFixedViewChange(event: ChangeEvent<HTMLInputElement>, viewLabel: ViewLabel) {
    const files = event.currentTarget.files;
    if (files) void addPhotoFiles(files, viewLabel, true);
    event.currentTarget.value = "";
  }

  function onCloseUpChange(event: ChangeEvent<HTMLInputElement>) {
    const files = event.currentTarget.files;
    if (files) void addPhotoFiles(files, "close_up");
    event.currentTarget.value = "";
  }

  function onDrop(event: DragEvent<HTMLDivElement>, viewLabel: ViewLabel, replace = false) {
    event.preventDefault();
    event.currentTarget.dataset["dragging"] = "false";
    if (event.dataTransfer.files.length > 0) void addPhotoFiles(event.dataTransfer.files, viewLabel, replace);
  }

  function onDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.dataset["dragging"] = "true";
  }

  function onDragLeave(event: DragEvent<HTMLDivElement>) {
    event.currentTarget.dataset["dragging"] = "false";
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    const payload = buildPayload();
    const validation = reportInputSchema.safeParse(payload);
    if (!validation.success) {
      setErrorMessage(validation.error.issues[0]?.message ?? "Check the report details and try again.");
      return;
    }

    setIsBusy(true);
    setProgress(0);
    try {
      const result = await createReport({ data: validation.data });
      const nextSession: ReportSession = {
        reference: result.reference,
        token: result.token,
        uploadTickets: result.uploadTickets,
      };
      setSession(nextSession);
      await processSession(nextSession);
    } catch (error) {
      setErrorMessage(safeErrorMessage(error));
    } finally {
      setIsBusy(false);
    }
  }

  async function processSession(activeSession: ReportSession) {
    const total = activeSession.uploadTickets.length;
    let completed = 0;

    for (const ticket of activeSession.uploadTickets) {
      const currentStage = photoStages[ticket.clientId];
      if (currentStage === "complete") {
        completed += 1;
        continue;
      }

      const photo = photos.find((entry) => entry.clientId === ticket.clientId);
      if (!photo) throw new Error("A selected photo is no longer available. Keep this page open while it finishes.");

      if (currentStage !== "uploaded" && currentStage !== "analysing") {
        setStage(ticket.clientId, "uploading");
        const { error } = await supabase.storage
          .from("lost-found-evidence")
          .uploadToSignedUrl(ticket.path, ticket.token, photo.file, {
            contentType: photo.file.type,
            cacheControl: "3600",
            upsert: false,
          });
        if (error) {
          setStage(ticket.clientId, "failed");
          throw new Error(`The ${ticket.viewLabel.replace("_", " ")} photo could not be uploaded. You can retry it.`);
        }
        setStage(ticket.clientId, "uploaded");
      }

      setStage(ticket.clientId, "analysing");
      const analysis = await analyzeImage({
        data: {
          reference: activeSession.reference,
          token: activeSession.token,
          imageId: ticket.imageId,
        },
      });
      if (analysis.status === "processing") {
        throw new Error("This photo is still being analyzed. Try again in a moment.");
      }
      setStage(ticket.clientId, "complete");
      completed += 1;
      setProgress(total > 0 ? Math.round((completed / total) * 92) : 92);
    }

    setProgress(96);
    const result = await finalizeAnalysis({
      data: { reference: activeSession.reference, token: activeSession.token },
    });
    if (result.status !== "complete") {
      throw new Error("The report is safe, but the photos are not ready for matching. Retry the analysis when they finish.");
    }
    setFingerprint(result.fingerprint);
    setCandidateCount(result.matchCount);
    setProgress(100);
  }

  async function copyCredentials() {
    if (!session) return;
    try {
      await navigator.clipboard.writeText(`${session.reference}\n${session.token}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setErrorMessage("Select and copy the report reference and private token separately.");
    }
  }

  function clearDraft() {
    for (const photo of photos) URL.revokeObjectURL(photo.previewUrl);
    setPhotos([]);
    setPhotoStages({});
    setSession(null);
    setFingerprint(null);
    setCandidateCount(null);
    setProgress(0);
    setErrorMessage("");
  }

  function buildPayload(): ReportInput {
    const imageInputs: ReportImageInput[] = photos.map((photo) => ({
      clientId: photo.clientId,
      viewLabel: photo.viewLabel,
      contentType: photo.file.type as ReportImageInput["contentType"],
      byteSize: photo.file.size,
    }));
    const occurred = occurredAt ? new Date(occurredAt) : null;

    return {
      reportType,
      category,
      objectType,
      description,
      brand,
      model,
      primaryColor,
      secondaryColors: [],
      material: "",
      texture: "",
      visibleMarkings: [],
      stickers: [],
      damages: [],
      distinctiveFeatures: distinctiveFeatures
        .split(/[\n,]+/)
        .map((value) => value.trim())
        .filter(Boolean),
      visibleText: [],
      locationText,
      occurredAt: occurred && Number.isFinite(occurred.getTime()) ? occurred.toISOString() : null,
      reporterEmail,
      reporterPhone,
      finderPrivateDetails,
      images: imageInputs,
    };
  }

  if (session) {
    const uploadedCount = Object.values(photoStages).filter((stage) => stage === "complete").length;
    const isComplete = fingerprint !== null;
    return (
      <main className="mx-auto w-full max-w-6xl px-4 pb-20 pt-10 sm:px-7 lg:px-10 lg:pt-14">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-16">
          <section aria-labelledby="receipt-title">
            <p className="mono-kicker">CASE RECEIPT / {session.reference}</p>
            <div className="mt-5 flex size-14 items-center justify-center rounded-full bg-success text-success-foreground">
              {isBusy ? <LoaderCircle className="size-6 animate-spin" /> : <Check className="size-6" />}
            </div>
            <h1 id="receipt-title" className="mt-5 font-display text-4xl leading-tight sm:text-5xl">
              {isComplete ? "Report filed." : "Your report is in."}
            </h1>
            <p className="mt-3 max-w-xl text-base leading-7 text-muted-foreground">
              {isComplete
                ? "Save the reference and private token below. Keep the token to yourself; it unlocks this report."
                : "Your private case is saved. Photo review and matching are still underway."}
            </p>

            <div className="mt-8 border-y border-border py-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="mono-kicker">PRIVATE TRACKING DETAILS</span>
                <Button type="button" variant="outline" size="sm" onClick={() => void copyCredentials()}>
                  {copied ? <Check /> : <Clipboard />}
                  {copied ? "Copied" : "Copy both"}
                </Button>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground">Report reference</p>
                  <p className="mt-1 break-all font-mono text-lg font-medium">{session.reference}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase text-muted-foreground">Private tracking token</p>
                  <p className="mt-1 break-all font-mono text-sm font-medium">{session.token}</p>
                </div>
              </div>
              <p className="mt-4 flex gap-2 text-sm leading-6 text-muted-foreground">
                <LockKeyhole className="mt-1 size-4 shrink-0 text-primary" />
                This token cannot be recovered after you leave. Do not share it with anyone.
              </p>
            </div>

            {session.uploadTickets.length > 0 && (
              <div className="mt-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-2xl">Photo analysis</h2>
                  <span className="mono-kicker">{uploadedCount} / {session.uploadTickets.length} complete</span>
                </div>
                <Progress value={progress} className="mt-4 h-2" aria-label="Photo analysis progress" />
              </div>
            )}

            {fingerprint && (
              <div className="mt-8 border-l-2 border-primary pl-5">
                <p className="mono-kicker">VISUAL FINGERPRINT</p>
                <p className="mt-2 text-sm leading-6">
                  {fingerprint.availableAngles.length > 0
                    ? `${fingerprint.availableAngles.map(formatView).join(", ")} views analyzed.`
                    : "No photographs were supplied; visual traits were not inferred."}
                </p>
                {fingerprint.missingAngles.length > 0 && (
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    Not provided: {fingerprint.missingAngles.map(formatView).join(", ")}.
                  </p>
                )}
                {fingerprint.observationConflicts.length > 0 && (
                  <p className="mt-3 text-sm text-destructive">
                    Review needed: {fingerprint.observationConflicts.join(" ")}
                  </p>
                )}
                <p className="mt-3 text-sm text-muted-foreground">
                  {candidateCount && candidateCount > 0
                    ? `${candidateCount} potential match${candidateCount === 1 ? "" : "es"} ranked for private review.`
                    : "No potential match is available yet. You can check again from the tracking page."}
                  {fingerprint.availableAngles.length > 0 &&
                    ` Image confidence: ${Math.round(fingerprint.analysisConfidence * 100)}%.`}
                </p>
              </div>
            )}

            {errorMessage && (
              <div role="alert" className="mt-6 border-l-2 border-destructive bg-destructive/5 px-4 py-3 text-sm leading-6 text-destructive">
                {errorMessage}
              </div>
            )}

            {!isComplete && !isBusy && (
              <Button className="mt-6" type="button" variant="outline" onClick={() => void retrySession()}>
                <RefreshCw />
                Retry pending work
              </Button>
            )}

            <div className="mt-10 flex flex-wrap gap-3">
              <Button type="button" onClick={clearDraft}>
                File another report
                <ArrowUpRight />
              </Button>
            </div>
          </section>

          <aside className="border-t border-border pt-5 lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
            <p className="mono-kicker">REPORT TYPE</p>
            <p className="mt-2 font-display text-2xl capitalize">{reportType} item</p>
            <p className="mt-5 text-sm leading-6 text-muted-foreground">
              Private contact details and ownership clues stay out of public match results.
            </p>
            <div className="mt-8 space-y-3">
              {photos.map((photo) => (
                <div key={photo.clientId} className="flex items-center gap-3 border-b border-border pb-3">
                  <img src={photo.previewUrl} alt={`${formatView(photo.viewLabel)} item view`} className="size-14 rounded-sm object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{formatView(photo.viewLabel)}</p>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {photoStages[photo.clientId] ?? "queued"} · {photo.qualityNote}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      </main>
    );
  }

  async function retrySession() {
    if (!session) return;
    setErrorMessage("");
    setIsBusy(true);
    try {
      await processSession(session);
    } catch (error) {
      setErrorMessage(safeErrorMessage(error));
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-7xl px-4 pb-20 pt-8 sm:px-7 lg:px-10 lg:pt-12">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,0.78fr)] lg:gap-16">
        <section aria-labelledby="report-heading" className="min-w-0">
          <p className="mono-kicker">ANNAMACHARYA COLLEGE / INTAKE DESK</p>
          <h1 id="report-heading" className="mt-4 max-w-2xl font-display text-4xl leading-[1.08] sm:text-5xl lg:text-6xl">
            Lost something? Found something?
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground">
            Start a private report for an item on campus. Add the details you remember and any real photographs you have.
          </p>

          <Tabs value={reportType} onValueChange={(value) => value === "lost" || value === "found" ? setReportType(value) : undefined} className="mt-8">
            <TabsList aria-label="Report type" className="h-11 w-full justify-start rounded-none border-b border-border bg-transparent p-0">
              <TabsTrigger value="lost" className="h-11 rounded-none border-b-2 border-transparent px-5 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">
                I lost an item
              </TabsTrigger>
              <TabsTrigger value="found" className="h-11 rounded-none border-b-2 border-transparent px-5 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">
                I found an item
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <form onSubmit={(event) => void handleSubmit(event)} className="mt-8 space-y-8">
            <section className="space-y-5" aria-labelledby="item-details-heading">
              <div className="flex items-end justify-between gap-4 border-b border-border pb-3">
                <h2 id="item-details-heading" className="font-display text-2xl">Item details</h2>
                <span className="mono-kicker">01 / CASE</span>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="category">Category</Label>
                  <Select value={category} onValueChange={setCategory}>
                    <SelectTrigger id="category"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {categories.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="object-type">What is it?</Label>
                  <Input id="object-type" value={objectType} onChange={(event) => setObjectType(event.target.value)} maxLength={100} placeholder="Item type" required />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="description">Description</Label>
                  <Textarea id="description" value={description} onChange={(event) => setDescription(event.target.value)} minLength={10} maxLength={1800} rows={3} placeholder="Describe the item and what happened." required />
                  <p className="text-xs text-muted-foreground">Do not include account passwords or private identity documents.</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="brand">Brand, if known</Label>
                  <Input id="brand" value={brand} onChange={(event) => setBrand(event.target.value)} maxLength={100} placeholder="Unknown is fine" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="model">Model, if known</Label>
                  <Input id="model" value={model} onChange={(event) => setModel(event.target.value)} maxLength={100} placeholder="Unknown is fine" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="color">Main color</Label>
                  <Input id="color" value={primaryColor} onChange={(event) => setPrimaryColor(event.target.value)} maxLength={60} placeholder="Color" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="features">Distinctive features</Label>
                  <Input id="features" value={distinctiveFeatures} onChange={(event) => setDistinctiveFeatures(event.target.value)} maxLength={1200} placeholder="Separate details with commas" />
                </div>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="location">Campus place</Label>
                  <Input id="location" value={locationText} onChange={(event) => setLocationText(event.target.value)} maxLength={180} placeholder="Building or campus spot" required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="occurred-at">Approximate date and time</Label>
                  <Input id="occurred-at" type="datetime-local" value={occurredAt} onChange={(event) => setOccurredAt(event.target.value)} />
                </div>
              </div>
            </section>

            {reportType === "found" && (
              <section className="space-y-3 border-l-2 border-signal pl-4" aria-labelledby="private-clue-heading">
                <div className="flex items-center gap-2 text-signal-foreground">
                  <LockKeyhole className="size-4" />
                  <h2 id="private-clue-heading" className="font-display text-xl">Private ownership clue</h2>
                </div>
                <Label htmlFor="private-details">A detail an owner would know</Label>
                <Textarea
                  id="private-details"
                  value={finderPrivateDetails}
                  onChange={(event) => setFinderPrivateDetails(event.target.value)}
                  maxLength={1500}
                  minLength={10}
                  rows={3}
                  placeholder="Keep at least one identifying detail out of the item description."
                  required
                />
                <p className="text-xs leading-5 text-muted-foreground">Used only for private ownership questions. It is not shown to claimants.</p>
              </section>
            )}

            <section className="space-y-5" aria-labelledby="contact-heading">
              <div className="flex items-end justify-between gap-4 border-b border-border pb-3">
                <h2 id="contact-heading" className="font-display text-2xl">Private contact</h2>
                <span className="mono-kicker">02 / PRIVATE</span>
              </div>
              <p className="text-sm leading-6 text-muted-foreground">Add an email address or phone number. Neither appears in public match results.</p>
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" autoComplete="email" value={reporterEmail} onChange={(event) => setReporterEmail(event.target.value)} maxLength={254} placeholder="Email address" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone</Label>
                  <Input id="phone" type="tel" autoComplete="tel" value={reporterPhone} onChange={(event) => setReporterPhone(event.target.value)} maxLength={40} placeholder="Phone number" />
                </div>
              </div>
            </section>

            {errorMessage && !session && (
              <div role="alert" className="border-l-2 border-destructive bg-destructive/5 px-4 py-3 text-sm leading-6 text-destructive">
                {errorMessage}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 border-t border-border pt-6">
              <Button type="submit" size="lg" disabled={isBusy}>
                {isBusy ? <LoaderCircle className="animate-spin" /> : <ArrowUpRight />}
                {isBusy ? "Saving report" : "Submit report"}
              </Button>
              <p className="max-w-sm text-xs leading-5 text-muted-foreground">A private reference and token appear after your report is saved.</p>
            </div>
          </form>
        </section>

        <aside className="min-w-0 border-t border-border pt-7 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0" aria-labelledby="photo-heading">
          <div className="flex items-end justify-between gap-3 border-b border-border pb-3">
            <div>
              <p className="mono-kicker">REAL PHOTO EVIDENCE</p>
              <h2 id="photo-heading" className="mt-2 font-display text-2xl">Available views</h2>
            </div>
            <span className="font-mono text-xs text-muted-foreground">{photos.length} / {MAX_REPORT_IMAGES}</span>
          </div>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">Add the angles you have. Missing views stay marked as unavailable.</p>

          <div className="mt-5 grid grid-cols-2 gap-3">
            {fixedViews.map((view) => {
              const photo = photos.find((entry) => entry.viewLabel === view.value);
              const inputId = `photo-${view.value}`;
              return (
                <div
                  key={view.value}
                  className="photo-slot group relative aspect-[4/3] overflow-hidden rounded-sm"
                  data-dragging="false"
                  onDragOver={onDragOver}
                  onDragLeave={onDragLeave}
                  onDrop={(event) => onDrop(event, view.value, true)}
                >
                  {photo ? (
                    <>
                      <img src={photo.previewUrl} alt={`${view.label} item photograph`} className="absolute inset-0 size-full object-cover" />
                      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-foreground/85 px-2 py-1.5 text-background">
                        <span className="truncate text-xs font-medium">{view.label}</span>
                        <Button type="button" size="icon" variant="ghost" title={`Remove ${view.label.toLowerCase()} photo`} aria-label={`Remove ${view.label.toLowerCase()} photo`} className="size-7 text-background hover:bg-background/15 hover:text-background" onClick={() => removePhoto(photo.clientId)}>
                          <Trash2 />
                        </Button>
                      </div>
                      <label htmlFor={inputId} className="absolute inset-x-0 top-0 bottom-10 cursor-pointer" aria-label={`Replace ${view.label.toLowerCase()} photo`} />
                    </>
                  ) : (
                    <label htmlFor={inputId} className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center gap-2 px-2 text-center text-muted-foreground transition-colors hover:text-foreground">
                      <ImagePlus className="size-5" />
                      <span className="text-sm font-medium">{view.label}</span>
                      <span className="text-[0.68rem]">Drop or choose a photo</span>
                    </label>
                  )}
                  <Input
                    ref={view.value === "front" ? inputRef : undefined}
                    id={inputId}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    className="sr-only"
                    onChange={(event) => onFixedViewChange(event, view.value)}
                  />
                </div>
              );
            })}
          </div>

          <div
            className="photo-slot mt-3 flex min-h-24 items-center justify-between gap-4 rounded-sm px-4 py-3"
            data-dragging="false"
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={(event) => onDrop(event, "close_up")}
          >
            <div>
              <div className="flex items-center gap-2">
                <FileImage className="size-4 text-primary" />
                <p className="text-sm font-medium">Close-ups</p>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Add more than one detail photo.</p>
            </div>
            <label htmlFor="photo-close-ups" className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium transition-colors hover:bg-accent">
              <Camera className="size-4" /> Add photos
            </label>
            <Input id="photo-close-ups" type="file" multiple accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" onChange={onCloseUpChange} />
          </div>

          {photos.filter((photo) => photo.viewLabel === "close_up").length > 0 && (
            <div className="mt-4 space-y-2">
              {photos.filter((photo) => photo.viewLabel === "close_up").map((photo, index) => (
                <div key={photo.clientId} className="flex items-center gap-3 border-b border-border pb-2">
                  <img src={photo.previewUrl} alt={`Close-up photograph ${index + 1}`} className="size-11 rounded-sm object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium">Close-up {index + 1}</p>
                    <p className="truncate text-[0.68rem] text-muted-foreground">{photo.qualityNote}</p>
                  </div>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove close-up ${index + 1}`} title={`Remove close-up ${index + 1}`} onClick={() => removePhoto(photo.clientId)}>
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="mt-8 flex gap-3 border-t border-border pt-5 text-sm leading-6 text-muted-foreground">
            <Upload className="mt-1 size-4 shrink-0 text-primary" />
            <p>JPEG, PNG, or WebP only. Photos remain private. No unprovided views are generated.</p>
          </div>
        </aside>
      </div>
    </main>
  );
}

function supportedContentType(file: File): ReportImageInput["contentType"] | null {
  if (file.type === "image/jpeg" || file.type === "image/png" || file.type === "image/webp") return file.type;
  return null;
}

async function inspectImage(file: File): Promise<string> {
  if (file.size < 35_000) return "Small file; fine details may be hard to inspect";
  if (typeof createImageBitmap !== "function") return "Ready for image review";
  try {
    const bitmap = await createImageBitmap(file);
    const isSmall = bitmap.width < 600 || bitmap.height < 600;
    bitmap.close();
    return isSmall ? "Small image; close details may be hard to inspect" : "Image dimensions look usable";
  } catch {
    return "Image quality will be checked after upload";
  }
}

function formatView(view: string): string {
  if (view === "close_up") return "close-up";
  if (view === "interior") return "inside";
  return view;
}

function safeErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  return "The report could not be completed. Your details remain on this page so you can try again.";
}
