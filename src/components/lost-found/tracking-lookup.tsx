import { useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Eye, EyeOff, LoaderCircle, LockKeyhole, MapPin, Search, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { confirmItemHandover, getTrackedReport, submitOwnershipAnswers } from "@/lib/reports.functions";

type TrackerDetails = {
  report: {
    reference: string;
    reportType: string;
    category: string;
    objectType: string;
    description: string;
    locationText: string;
    occurredAt: string | null;
    status: string;
    verificationStatus: string;
    recoveryStatus: string;
    createdAt: string;
    fingerprint: {
      availableAngles: string[];
      missingAngles: string[];
      imageQuality: string | null;
      analysisConfidence: number;
      observationConflicts: string[];
    } | null;
    photos: Array<{
      id: string;
      viewLabel: string;
      analysisStatus: string;
      photoUrl: string | null;
      observation: { objectType: string | null; primaryColor: string | null; imageQuality: string | null; confidence: number | null } | null;
    }>;
  };
  matches: Array<{
    id: string;
    score: number | null;
    reviewStatus: string;
    verification: { id: string; status: string; questions: string[] } | null;
    handover: {
      scheduled: boolean;
      yourConfirmationReceived: boolean;
      otherConfirmationReceived: boolean;
      complete: boolean;
    };
  }>;
};

export function TrackingLookup() {
  const loadTrackedReport = useServerFn(getTrackedReport);
  const sendAnswers = useServerFn(submitOwnershipAnswers);
  const confirmHandover = useServerFn(confirmItemHandover);
  const [reference, setReference] = useState("");
  const [token, setToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [tracked, setTracked] = useState<TrackerDetails | null>(null);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  async function loadReport(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setErrorMessage("");
    setNotice("");
    setIsBusy(true);
    try {
      const result = await loadTrackedReport({ data: { reference, token } });
      setTracked(result as TrackerDetails);
    } catch (error) {
      setTracked(null);
      setErrorMessage(error instanceof Error ? error.message : "The report could not be opened.");
    } finally {
      setIsBusy(false);
    }
  }

  async function submitAnswers(verificationId: string, questions: string[]) {
    const responseAnswers = answers[verificationId] ?? [];
    if (responseAnswers.length !== questions.length || responseAnswers.some((answer) => answer.trim().length === 0)) {
      setErrorMessage("Answer each question before submitting.");
      return;
    }

    setErrorMessage("");
    setIsBusy(true);
    try {
      await sendAnswers({ data: { reference, token, verificationId, answers: responseAnswers } });
      setNotice("Answers received. An authorized campus reviewer will review them privately.");
      await refreshCurrentReport();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The ownership answers could not be sent.");
    } finally {
      setIsBusy(false);
    }
  }

  async function confirmRecovery(matchId: string) {
    setErrorMessage("");
    setIsBusy(true);
    try {
      const result = await confirmHandover({ data: { reference, token, matchId } });
      setNotice(
        result.bothPartiesConfirmed
          ? "Both parties confirmed. The recovery is complete."
          : "Your confirmation is saved. The other party must confirm before recovery is complete.",
      );
      await refreshCurrentReport();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The recovery confirmation could not be saved.");
    } finally {
      setIsBusy(false);
    }
  }

  async function refreshCurrentReport() {
    const result = await loadTrackedReport({ data: { reference, token } });
    setTracked(result as TrackerDetails);
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-20 pt-8 sm:px-7 lg:px-10 lg:pt-14">
      <div className="grid gap-10 lg:grid-cols-[minmax(19rem,0.72fr)_minmax(0,1.28fr)] lg:gap-16">
        <section aria-labelledby="tracking-title">
          <p className="mono-kicker">ANNAMACHARYA COLLEGE / PRIVATE CASE ACCESS</p>
          <h1 id="tracking-title" className="mt-4 font-display text-4xl leading-tight sm:text-5xl">Track a report</h1>
          <p className="mt-4 text-base leading-7 text-muted-foreground">
            Enter the reference and the private token you received when the case was filed.
          </p>

          <form onSubmit={(event) => void loadReport(event)} className="mt-8 space-y-5">
            <div className="space-y-2">
              <Label htmlFor="case-reference">Report reference</Label>
              <Input id="case-reference" autoComplete="off" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="AC-…" minLength={8} maxLength={24} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="private-token">Private tracking token</Label>
              <div className="flex gap-2">
                <Input
                  id="private-token"
                  type={showToken ? "text" : "password"}
                  autoComplete="off"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  minLength={43}
                  maxLength={43}
                  required
                  className="font-mono"
                />
                <Button type="button" size="icon" variant="outline" aria-label={showToken ? "Hide private token" : "Show private token"} title={showToken ? "Hide token" : "Show token"} onClick={() => setShowToken((visible) => !visible)}>
                  {showToken ? <EyeOff /> : <Eye />}
                </Button>
              </div>
            </div>
            {errorMessage && <p role="alert" className="text-sm leading-6 text-destructive">{errorMessage}</p>}
            {notice && <p role="status" className="text-sm leading-6 text-success">{notice}</p>}
            <Button type="submit" size="lg" disabled={isBusy}>
              {isBusy ? <LoaderCircle className="animate-spin" /> : <Search />}
              Open private case
            </Button>
          </form>

          <div className="mt-10 border-t border-border pt-5">
            <p className="flex gap-2 text-sm leading-6 text-muted-foreground">
              <LockKeyhole className="mt-1 size-4 shrink-0 text-primary" />
              Neither a reference nor a token alone can open a report. Contact details and finder clues stay private.
            </p>
          </div>
        </section>

        <section aria-live="polite" className="min-w-0 border-t border-border pt-7 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          {tracked ? (
            <div>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
                <div>
                  <p className="mono-kicker">{tracked.report.reference} / {tracked.report.reportType.toUpperCase()}</p>
                  <h2 className="mt-2 font-display text-3xl">{tracked.report.objectType}</h2>
                  <p className="mt-2 text-sm text-muted-foreground">{tracked.report.category} · {tracked.report.status.replaceAll("_", " ")}</p>
                </div>
                <div className="flex items-center gap-2 text-sm text-primary">
                  <ShieldCheck className="size-4" /> Private case
                </div>
              </div>

              <dl className="grid gap-5 py-5 sm:grid-cols-2">
                <div>
                  <dt className="mono-kicker">DESCRIPTION</dt>
                  <dd className="mt-2 text-sm leading-6">{tracked.report.description}</dd>
                </div>
                <div>
                  <dt className="mono-kicker">CAMPUS PLACE</dt>
                  <dd className="mt-2 flex gap-2 text-sm leading-6"><MapPin className="mt-1 size-4 shrink-0 text-primary" />{tracked.report.locationText}</dd>
                </div>
                <div>
                  <dt className="mono-kicker">VERIFICATION</dt>
                  <dd className="mt-2 text-sm capitalize">{tracked.report.verificationStatus.replaceAll("_", " ")}</dd>
                </div>
                <div>
                  <dt className="mono-kicker">RECOVERY</dt>
                  <dd className="mt-2 text-sm capitalize">{tracked.report.recoveryStatus.replaceAll("_", " ")}</dd>
                </div>
              </dl>

              {tracked.report.photos.length > 0 && (
                <section className="border-t border-border py-5" aria-labelledby="tracked-photos-title">
                  <div className="flex items-end justify-between gap-4">
                    <h3 id="tracked-photos-title" className="font-display text-xl">Submitted photographs</h3>
                    <span className="mono-kicker">{tracked.report.photos.filter((photo) => photo.analysisStatus === "complete").length} / {tracked.report.photos.length} analyzed</span>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {tracked.report.photos.map((photo) => (
                      <figure key={photo.id} className="min-w-0">
                        {photo.photoUrl ? (
                          <img src={photo.photoUrl} alt={`${photo.viewLabel.replace("_", " ")} view`} className="aspect-[4/3] w-full rounded-sm object-cover" />
                        ) : (
                          <div className="flex aspect-[4/3] items-center justify-center bg-muted text-xs text-muted-foreground">Private photo unavailable</div>
                        )}
                        <figcaption className="mt-2 flex justify-between gap-2 text-xs">
                          <span className="capitalize">{photo.viewLabel.replace("_", " ")}</span>
                          <span className="text-muted-foreground">{photo.analysisStatus.replaceAll("_", " ")}</span>
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                </section>
              )}

              {tracked.report.fingerprint && (
                <section className="border-t border-border py-5" aria-labelledby="fingerprint-title">
                  <h3 id="fingerprint-title" className="font-display text-xl">Visual fingerprint</h3>
                  {tracked.report.fingerprint.availableAngles.length > 0 ? (
                    <>
                      <p className="mt-2 text-sm leading-6">Analyzed: {tracked.report.fingerprint.availableAngles.map(formatAngle).join(", ")}.</p>
                      {tracked.report.fingerprint.missingAngles.length > 0 && (
                        <p className="mt-1 text-sm leading-6 text-muted-foreground">Unavailable: {tracked.report.fingerprint.missingAngles.map(formatAngle).join(", ")}.</p>
                      )}
                      <p className="mt-2 text-xs text-muted-foreground">Image confidence {Math.round(tracked.report.fingerprint.analysisConfidence * 100)}%. This is a lead, not proof of ownership.</p>
                    </>
                  ) : (
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">No visual analysis is available because no photographs were supplied.</p>
                  )}
                  {tracked.report.fingerprint.observationConflicts.length > 0 && (
                    <p className="mt-3 text-sm text-destructive">Photos need review: {tracked.report.fingerprint.observationConflicts.join(" ")}</p>
                  )}
                </section>
              )}

              <section className="border-t border-border py-5" aria-labelledby="potential-matches-title">
                <div className="flex items-end justify-between gap-4">
                  <h3 id="potential-matches-title" className="font-display text-xl">Potential matches</h3>
                  <span className="mono-kicker">{tracked.matches.length} ranked</span>
                </div>
                {tracked.matches.length > 0 ? (
                  <div className="mt-4 space-y-5">
                    {tracked.matches.map((match, index) => (
                      <article key={match.id} className="border-b border-border pb-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="font-medium">Candidate {String(index + 1).padStart(2, "0")}</p>
                          <span className="font-mono text-sm text-primary">{match.score === null ? "—" : `${Math.round(match.score)} / 100`}</span>
                        </div>
                        <Progress value={match.score ?? 0} className="mt-3 h-1.5" aria-label={`Potential match score ${match.score ?? 0} percent`} />
                        <p className="mt-3 text-sm text-muted-foreground">
                          {match.reviewStatus.replaceAll("_", " ")}. A score or AI assessment is not proof of ownership.
                        </p>

                        {match.verification && (
                          <div className="mt-5 border-l-2 border-signal pl-4">
                            <p className="mono-kicker">PRIVATE OWNERSHIP CHECK / {match.verification.status.replaceAll("_", " ")}</p>
                            {match.verification.status === "questions_ready" ? (
                              <div className="mt-3 space-y-4">
                                {match.verification.questions.map((question, questionIndex) => (
                                  <div key={`${match.verification?.id}-${questionIndex}`} className="space-y-2">
                                    <Label htmlFor={`${match.verification?.id}-${questionIndex}`}>{question}</Label>
                                    <Textarea
                                      id={`${match.verification?.id}-${questionIndex}`}
                                      rows={2}
                                      maxLength={500}
                                      value={answers[match.verification?.id ?? ""]?.[questionIndex] ?? ""}
                                      onChange={(event) => {
                                        const verificationId = match.verification?.id ?? "";
                                        const currentAnswers = answers[verificationId] ?? Array.from({ length: match.verification?.questions.length ?? 0 }, () => "");
                                        const nextAnswers = [...currentAnswers];
                                        nextAnswers[questionIndex] = event.target.value;
                                        setAnswers((current) => ({ ...current, [verificationId]: nextAnswers }));
                                      }}
                                    />
                                  </div>
                                ))}
                                <Button type="button" variant="outline" disabled={isBusy} onClick={() => void submitAnswers(match.verification?.id ?? "", match.verification?.questions ?? [])}>
                                  <ShieldCheck /> Send answers privately
                                </Button>
                              </div>
                            ) : (
                              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                                Your answers are not shown here. Campus staff review ownership evidence privately.
                              </p>
                            )}
                          </div>
                        )}

                        {match.handover.scheduled && !match.handover.complete && (
                          <div className="mt-5 border-l-2 border-primary pl-4">
                            <p className="text-sm font-medium">Campus handover scheduled</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                              Your confirmation: {match.handover.yourConfirmationReceived ? "received" : "needed"} · Other party: {match.handover.otherConfirmationReceived ? "received" : "needed"}
                            </p>
                            {!match.handover.yourConfirmationReceived && (
                              <Button type="button" className="mt-3" variant="outline" disabled={isBusy} onClick={() => void confirmRecovery(match.id)}>
                                <CheckCircle2 /> Confirm handover
                              </Button>
                            )}
                          </div>
                        )}
                        {match.handover.complete && <p className="mt-4 text-sm text-success">Both parties confirmed recovery.</p>}
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">No potential match has been recorded yet. Check this page again later.</p>
                )}
              </section>
            </div>
          ) : (
            <div className="paper-grid flex min-h-72 flex-col justify-between rounded-sm border border-border p-6 sm:p-8">
              <div className="flex size-11 items-center justify-center rounded-full bg-secondary text-primary"><Search className="size-5" /></div>
              <div className="mt-12">
                <p className="mono-kicker">CASE ACCESS</p>
                <h2 className="mt-2 font-display text-3xl">Your private report, and nothing else.</h2>
                <p className="mt-3 max-w-lg text-sm leading-6 text-muted-foreground">
                  The two-part key opens only the case it belongs to. Other reports and their contact details stay hidden.
                </p>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function formatAngle(value: string): string {
  if (value === "close_up") return "close-up";
  if (value === "interior") return "inside";
  return value;
}
