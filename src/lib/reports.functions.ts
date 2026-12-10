import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { Json } from "@/integrations/supabase/types";
import { hashTrackingToken, randomToken } from "@/lib/tracking-crypto";
import {
  handoverConfirmationSchema,
  reportInputSchema,
  trackingInputSchema,
  verificationAnswersSchema,
} from "@/lib/lost-found-schemas";

const analyzeImageInputSchema = trackingInputSchema.extend({ imageId: z.string().uuid() });
const createVerificationInputSchema = z.object({ matchId: z.string().uuid() });

export const createLostFoundReport = createServerFn({ method: "POST" })
  .inputValidator((input) => reportInputSchema.parse(input))
  .handler(async ({ data }) => {
    const { enforceRequestLimit, getServiceClient, writeReportEvent } = await import("@/lib/lost-found.server");
    const client = await getServiceClient();
    await enforceRequestLimit(client, "report_create", 5);

    const trackingToken = randomToken();
    const reference = `AC-${randomToken(12).toUpperCase()}`;
    const tokenHash = await hashTrackingToken(trackingToken);

    const { data: report, error: reportError } = await client
      .from("lost_found_reports")
      .insert({
        reference,
        token_hash: tokenHash,
        report_type: data.reportType,
        category: data.category,
        object_type: data.objectType,
        description: data.description,
        brand: data.brand || null,
        model: data.model || null,
        primary_color: data.primaryColor || null,
        secondary_colors: data.secondaryColors,
        material: data.material || null,
        texture: data.texture || null,
        visible_markings: data.visibleMarkings,
        stickers: data.stickers,
        damages: data.damages,
        distinctive_features: data.distinctiveFeatures,
        visible_text: data.visibleText,
        location_text: data.locationText,
        occurred_at: data.occurredAt,
        reporter_email: data.reporterEmail || null,
        reporter_phone: data.reporterPhone || null,
        finder_private_details: data.reportType === "found" ? data.finderPrivateDetails : null,
        status: data.images.length > 0 ? "photos_pending" : "received",
      })
      .select("id,reference")
      .single();

    if (reportError || !report) throw new Error("The report could not be saved. Please try again.");

    try {
      const localIdsByPath = new Map<string, string>();
      const imageRows = data.images.map((image) => {
        const objectPath = `${report.id}/${crypto.randomUUID()}.${extensionFor(image.contentType)}`;
        localIdsByPath.set(objectPath, image.clientId);
        return {
          report_id: report.id,
          object_path: objectPath,
          view_label: image.viewLabel,
          content_type: image.contentType,
          byte_size: image.byteSize,
          analysis_status: "pending",
        };
      });

      if (imageRows.length > 0) {
        const { data: insertedImages, error: imageInsertError } = await client
          .from("report_images")
          .insert(imageRows)
          .select("id,object_path,view_label");
        if (imageInsertError || !insertedImages) throw new Error("Photo details could not be saved.");

        const uploadTickets = await Promise.all(
          insertedImages.map(async (image) => {
            const { data: signedUpload, error: signedUploadError } = await client.storage
              .from("lost-found-evidence")
              .createSignedUploadUrl(image.object_path);
            if (signedUploadError || !signedUpload) throw new Error("Secure photo upload could not be prepared.");
            const clientId = localIdsByPath.get(image.object_path);
            if (!clientId) throw new Error("Photo upload mapping could not be prepared.");
            return {
              clientId,
              imageId: image.id,
              path: signedUpload.path,
              token: signedUpload.token,
              signedUrl: signedUpload.signedUrl,
              viewLabel: image.view_label,
            };
          }),
        );

        await writeReportEvent(client, report.id, "report_created", "reporter", {
          report_type: data.reportType,
          photos_attached: imageRows.length,
        });

        return { reference: report.reference, token: trackingToken, uploadTickets };
      }

      await writeReportEvent(client, report.id, "report_created", "reporter", {
        report_type: data.reportType,
        photos_attached: 0,
      });
      return { reference: report.reference, token: trackingToken, uploadTickets: [] };
    } catch (error) {
      await client.from("lost_found_reports").delete().eq("id", report.id);
      if (error instanceof Error && error.message.startsWith("Secure photo upload")) throw error;
      throw new Error("The report could not be prepared for private photo upload. Please try again.");
    }
  });

export const analyzeLostFoundImage = createServerFn({ method: "POST" })
  .inputValidator((input) => analyzeImageInputSchema.parse(input))
  .handler(async ({ data }) => {
    const { enforceRequestLimit, getReportWithToken, getServiceClient } = await import("@/lib/lost-found.server");
    const client = await getServiceClient();
    await enforceRequestLimit(client, "photo_analysis", 24);

    const report = await getReportWithToken(client, data);
    const { analyzeReportImage } = await import("@/lib/lost-found-ai.server");
    return analyzeReportImage(client, report, data.imageId);
  });

export const finalizeLostFoundAnalysis = createServerFn({ method: "POST" })
  .inputValidator((input) => trackingInputSchema.parse(input))
  .handler(async ({ data }) => {
    const { enforceRequestLimit, getReportWithToken, getServiceClient } = await import("@/lib/lost-found.server");
    const client = await getServiceClient();
    await enforceRequestLimit(client, "fingerprint_finalize", 12);

    const report = await getReportWithToken(client, data);
    const { data: images, error } = await client
      .from("report_images")
      .select("id,analysis_status")
      .eq("report_id", report.id)
      .limit(12);
    if (error) throw new Error("Photo progress could not be checked.");

    const photoRows = images ?? [];
    const pending = photoRows.filter((image) => image.analysis_status === "pending" || image.analysis_status === "processing");
    const failed = photoRows.filter((image) => image.analysis_status === "failed");
    if (pending.length > 0 || failed.length > 0) {
      return {
        status: failed.length > 0 ? "photos_need_attention" : "photos_processing",
        completed: photoRows.length - pending.length - failed.length,
        total: photoRows.length,
        failedImageIds: failed.map((image) => image.id),
      } as const;
    }

    const { buildFingerprintAndMatches } = await import("@/lib/lost-found-ai.server");
    const result = await buildFingerprintAndMatches(client, report);
    return {
      status: "complete" as const,
      fingerprint: {
        availableAngles: result.fingerprint.available_angles,
        missingAngles: result.fingerprint.missing_angles,
        imageQuality: result.fingerprint.image_quality,
        analysisConfidence: result.fingerprint.analysis_confidence,
        observationConflicts: result.fingerprint.observation_conflicts,
      },
      matchCount: result.matchCount,
    };
  });

export const getTrackedReport = createServerFn({ method: "POST" })
  .inputValidator((input) => trackingInputSchema.parse(input))
  .handler(async ({ data }) => {
    const { enforceRequestLimit, getReportWithToken, getServiceClient } = await import("@/lib/lost-found.server");
    const client = await getServiceClient();
    await enforceRequestLimit(client, "report_tracking", 30);

    const report = await getReportWithToken(client, data);
    const [{ data: imageRows }, { data: matchRows }] = await Promise.all([
      client
        .from("report_images")
        .select("id,object_path,view_label,analysis_status,per_image_analysis")
        .eq("report_id", report.id)
        .order("created_at", { ascending: true })
        .limit(12),
      report.report_type === "lost"
        ? client
            .from("report_matches")
            .select("id,lost_report_id,found_report_id,overall_score,review_status,lost_party_confirmed_at,found_party_confirmed_at")
            .eq("lost_report_id", report.id)
            .order("overall_score", { ascending: false })
            .limit(10)
        : client
            .from("report_matches")
            .select("id,lost_report_id,found_report_id,overall_score,review_status,lost_party_confirmed_at,found_party_confirmed_at")
            .eq("found_report_id", report.id)
            .order("overall_score", { ascending: false })
            .limit(10),
    ]);

    const photos = await Promise.all(
      (imageRows ?? []).map(async (image) => {
        const { data: signedFile } = await client.storage
          .from("lost-found-evidence")
          .createSignedUrl(image.object_path, 300);
        return {
          id: image.id,
          viewLabel: image.view_label,
          analysisStatus: image.analysis_status,
          photoUrl: signedFile?.signedUrl ?? null,
          observation: safeObservation(image.per_image_analysis),
        };
      }),
    );

    const matches = matchRows ?? [];
    const matchIds = matches.map((match) => match.id);
    let verifications: Array<{
      id: string;
      match_id: string;
      questions: Json;
      status: string;
    }> = [];
    if (report.report_type === "lost" && matchIds.length > 0) {
      const { data: verificationRows } = await client
        .from("report_verifications")
        .select("id,match_id,questions,status")
        .eq("claimant_report_id", report.id)
        .in("match_id", matchIds)
        .order("created_at", { ascending: false })
        .limit(10);
      verifications = verificationRows ?? [];
    }

    const fingerprint = safeFingerprint(report.visual_fingerprint);
    return {
      report: {
        reference: report.reference,
        reportType: report.report_type,
        category: report.category,
        objectType: report.object_type,
        description: report.description,
        locationText: report.location_text,
        occurredAt: report.occurred_at,
        status: report.status,
        verificationStatus: report.verification_status,
        recoveryStatus: report.recovery_status,
        createdAt: report.created_at,
        fingerprint,
        photos,
      },
      matches: matches.map((match) => {
        const verification = verifications.find((item) => item.match_id === match.id);
        const ownConfirmed = report.report_type === "lost"
          ? match.lost_party_confirmed_at !== null
          : match.found_party_confirmed_at !== null;
        const otherConfirmed = report.report_type === "lost"
          ? match.found_party_confirmed_at !== null
          : match.lost_party_confirmed_at !== null;
        return {
          id: match.id,
          score: match.overall_score,
          reviewStatus: match.review_status,
          verification: verification
            ? {
                id: verification.id,
                status: verification.status,
                questions: stringArray(verification.questions),
              }
            : null,
          handover: {
            scheduled: match.review_status === "handover_scheduled",
            yourConfirmationReceived: ownConfirmed,
            otherConfirmationReceived: otherConfirmed,
            complete: match.review_status === "recovered",
          },
        };
      }),
    };
  });

export const submitOwnershipAnswers = createServerFn({ method: "POST" })
  .inputValidator((input) => verificationAnswersSchema.parse(input))
  .handler(async ({ data }) => {
    const { enforceRequestLimit, getReportWithToken, getServiceClient } = await import("@/lib/lost-found.server");
    const client = await getServiceClient();
    await enforceRequestLimit(client, "ownership_answers", 8);

    const report = await getReportWithToken(client, data);
    if (report.report_type !== "lost") throw new Error("Ownership questions are available to the lost-item claimant only.");
    const { data: verification, error } = await client
      .from("report_verifications")
      .select("id,questions,status")
      .eq("id", data.verificationId)
      .eq("claimant_report_id", report.id)
      .maybeSingle();
    if (error || !verification) throw new Error("This ownership check is not available for the report.");
    if (verification.status === "pending_admin_review" || verification.status === "approved") {
      throw new Error("Your answers are already with the campus review team.");
    }
    const questions = stringArray(verification.questions);
    if (questions.length !== data.answers.length) throw new Error("Answer every ownership question before submitting.");

    const { assessOwnershipAnswers } = await import("@/lib/lost-found-ai.server");
    await assessOwnershipAnswers(client, verification.id, data.answers);
    return { status: "pending_admin_review" as const };
  });

export const confirmItemHandover = createServerFn({ method: "POST" })
  .inputValidator((input) => handoverConfirmationSchema.parse(input))
  .handler(async ({ data }) => {
    const { enforceRequestLimit, getReportWithToken, getServiceClient, writeReportEvent } = await import("@/lib/lost-found.server");
    const client = await getServiceClient();
    await enforceRequestLimit(client, "handover_confirmation", 8);

    const report = await getReportWithToken(client, data);
    const { data: match, error } = await client
      .from("report_matches")
      .select("*")
      .eq("id", data.matchId)
      .maybeSingle();
    if (error || !match) throw new Error("This recovery request is not available.");
    const isLostParty = match.lost_report_id === report.id;
    const isFoundParty = match.found_report_id === report.id;
    if (!isLostParty && !isFoundParty) throw new Error("The private token does not authorize this recovery.");
    if (match.review_status !== "handover_scheduled") {
      throw new Error("The campus recovery coordinator has not scheduled this handover yet.");
    }

    const confirmationColumn = isLostParty ? "lost_party_confirmed_at" : "found_party_confirmed_at";
    const alreadyConfirmed = isLostParty ? match.lost_party_confirmed_at : match.found_party_confirmed_at;
    if (!alreadyConfirmed) {
      const confirmationTime = new Date().toISOString();
      const update = isLostParty
        ? { lost_party_confirmed_at: confirmationTime }
        : { found_party_confirmed_at: confirmationTime };
      const { error: updateError } = await client
        .from("report_matches")
        .update(update)
        .eq("id", match.id)
        .is(confirmationColumn, null);
      if (updateError) throw new Error("Your handover confirmation could not be saved.");
      await writeReportEvent(client, report.id, "handover_confirmed", report.report_type, {
        match_id: match.id,
      });
    }

    const { data: latestMatch, error: latestError } = await client
      .from("report_matches")
      .select("lost_party_confirmed_at,found_party_confirmed_at,review_status")
      .eq("id", match.id)
      .single();
    if (latestError || !latestMatch) throw new Error("The recovery confirmation could not be checked.");

    const bothConfirmed = latestMatch.lost_party_confirmed_at !== null && latestMatch.found_party_confirmed_at !== null;
    if (bothConfirmed && latestMatch.review_status !== "recovered") {
      const { error: matchUpdateError } = await client
        .from("report_matches")
        .update({ review_status: "recovered" })
        .eq("id", match.id);
      if (matchUpdateError) throw new Error("The recovery status could not be completed.");

      await Promise.all([
        client
          .from("lost_found_reports")
          .update({ status: "recovered", recovery_status: "recovered" })
          .eq("id", match.lost_report_id),
        client
          .from("lost_found_reports")
          .update({ status: "recovered", recovery_status: "recovered" })
          .eq("id", match.found_report_id),
        writeReportEvent(client, match.lost_report_id, "recovery_completed", "system", { match_id: match.id }),
        writeReportEvent(client, match.found_report_id, "recovery_completed", "system", { match_id: match.id }),
      ]);
    }

    return {
      confirmed: true,
      bothPartiesConfirmed: bothConfirmed,
      status: bothConfirmed ? "recovered" as const : "waiting_for_other_party" as const,
    };
  });

function extensionFor(contentType: string): string {
  if (contentType === "image/png") return "png";
  if (contentType === "image/webp") return "webp";
  return "jpg";
}

function safeObservation(value: Json | null) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, Json | undefined>;
  const observation = record["observation"];
  if (!observation || typeof observation !== "object" || Array.isArray(observation)) return null;
  const details = observation as Record<string, Json | undefined>;
  return {
    objectType: typeof details["object_type"] === "string" ? details["object_type"] : null,
    primaryColor: typeof details["primary_color"] === "string" ? details["primary_color"] : null,
    imageQuality: typeof details["image_quality"] === "string" ? details["image_quality"] : null,
    confidence: typeof details["analysis_confidence"] === "number" ? details["analysis_confidence"] : null,
  };
}

function safeFingerprint(value: Json | null) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, Json | undefined>;
  return {
    category: stringValue(record["category"]),
    objectType: stringValue(record["object_type"]),
    brand: stringValue(record["brand"]),
    model: stringValue(record["model"]),
    primaryColor: stringValue(record["primary_color"]),
    secondaryColors: stringArray(record["secondary_colors"]),
    shape: stringValue(record["shape"]),
    material: stringValue(record["material"]),
    texture: stringValue(record["texture"]),
    visibleMarkings: stringArray(record["visible_markings"]),
    stickers: stringArray(record["stickers"]),
    scratches: stringArray(record["scratches"]),
    damages: stringArray(record["damages"]),
    distinctiveFeatures: stringArray(record["distinctive_features"]),
    visibleText: stringArray(record["visible_text"]),
    availableAngles: stringArray(record["available_angles"]),
    missingAngles: stringArray(record["missing_angles"]),
    imageQuality: stringValue(record["image_quality"]),
    analysisConfidence: typeof record["analysis_confidence"] === "number" ? record["analysis_confidence"] : 0,
    observationConflicts: stringArray(record["observation_conflicts"]),
  };
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}
