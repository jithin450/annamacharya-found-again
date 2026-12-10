import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const reportStatusInput = z.object({
  reportId: z.string().uuid(),
  status: z.enum(["open", "needs_review", "disputed", "suspicious", "withdrawn"]),
  note: z.string().trim().max(500),
});

const verificationReviewInput = z.object({
  verificationId: z.string().uuid(),
  decision: z.enum(["approved", "rejected", "needs_review"]),
  note: z.string().trim().max(500),
});

const scheduleRecoveryInput = z.object({
  matchId: z.string().uuid(),
  note: z.string().trim().max(500),
});

const createVerificationInputSchema = z.object({ matchId: z.string().uuid() });

const locationInput = z.object({
  name: z.string().trim().min(2).max(100),
  building: z.string().trim().max(120),
  details: z.string().trim().max(300),
});

const locationActiveInput = z.object({
  locationId: z.string().uuid(),
  isActive: z.boolean(),
});

const profileInput = z.object({
  fullName: z.string().trim().min(2).max(100),
  avatarUrl: z
    .string()
    .trim()
    .max(600)
    .refine((value) => value.length === 0 || (value.startsWith("https://") && z.url().safeParse(value).success)),
});

export const loadAdminOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireAdministrator, getServiceClient } = await import("@/lib/lost-found.server");
    const role = await requireAdministrator(context.supabase, context.userId);
    const client = await getServiceClient();

    const [
      { data: profile },
      { data: reports, error: reportsError },
      { data: matches },
      { data: verifications },
      { data: locations },
      { data: events },
      { count: totalCount },
      { count: lostCount },
      { count: foundCount },
      { count: suspiciousCount },
    ] = await Promise.all([
      context.supabase
        .from("profiles")
        .select("id,full_name,avatar_url")
        .eq("id", context.userId)
        .maybeSingle(),
      client
        .from("lost_found_reports")
        .select(
          "id,reference,report_type,category,object_type,description,brand,model,primary_color,material,texture,visible_markings,stickers,damages,distinctive_features,visible_text,location_text,occurred_at,reporter_email,reporter_phone,finder_private_details,status,visual_fingerprint,image_quality,analysis_confidence,verification_status,recovery_status,created_at",
        )
        .order("created_at", { ascending: false })
        .limit(100),
      client
        .from("report_matches")
        .select("*")
        .order("overall_score", { ascending: false })
        .limit(100),
      client
        .from("report_verifications")
        .select("id,match_id,claimant_report_id,questions,expected_answers,submitted_answers,assessment,status,reviewed_by,reviewed_at,created_at")
        .order("created_at", { ascending: false })
        .limit(100),
      client.from("campus_locations").select("*").order("name").limit(100),
      client.from("report_events").select("*").order("created_at", { ascending: false }).limit(120),
      client.from("lost_found_reports").select("id", { count: "exact", head: true }),
      client.from("lost_found_reports").select("id", { count: "exact", head: true }).eq("report_type", "lost"),
      client.from("lost_found_reports").select("id", { count: "exact", head: true }).eq("report_type", "found"),
      client.from("lost_found_reports").select("id", { count: "exact", head: true }).eq("status", "suspicious"),
    ]);

    if (reportsError) throw new Error("Campus reports could not be loaded.");

    const reportIds = (reports ?? []).map((report) => report.id);
    const { data: images } = reportIds.length > 0
      ? await client
          .from("report_images")
          .select("id,report_id,object_path,view_label,analysis_status,analysis_error,per_image_analysis,byte_size,content_type")
          .in("report_id", reportIds)
          .order("created_at", { ascending: false })
          .limit(360)
      : { data: [] };

    const signedImages = await Promise.all(
      (images ?? []).map(async (image) => {
        const { data: signedFile } = await client.storage
          .from("lost-found-evidence")
          .createSignedUrl(image.object_path, 600);
        return {
          id: image.id,
          reportId: image.report_id,
          viewLabel: image.view_label,
          analysisStatus: image.analysis_status,
          analysisError: image.analysis_error,
          byteSize: image.byte_size,
          contentType: image.content_type,
          photoUrl: signedFile?.signedUrl ?? null,
          observation: safeObservation(image.per_image_analysis),
        };
      }),
    );

    return {
      role,
      profile: profile ?? { id: context.userId, full_name: "", avatar_url: null },
      reports: reports ?? [],
      images: signedImages,
      matches: matches ?? [],
      verifications: verifications ?? [],
      locations: locations ?? [],
      events: events ?? [],
      analytics: {
        total: totalCount ?? 0,
        lost: lostCount ?? 0,
        found: foundCount ?? 0,
        suspicious: suspiciousCount ?? 0,
      },
    };
  });

export const updateAdminProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => profileInput.parse(input))
  .handler(async ({ data, context }) => {
    const { requireAdministrator, getServiceClient } = await import("@/lib/lost-found.server");
    await requireAdministrator(context.supabase, context.userId);
    const client = await getServiceClient();
    const { error } = await client
      .from("profiles")
      .upsert(
        { id: context.userId, full_name: data.fullName, avatar_url: data.avatarUrl || null },
        { onConflict: "id" },
      );
    if (error) throw new Error("Your administrator profile could not be saved.");
    return { fullName: data.fullName, avatarUrl: data.avatarUrl || null };
  });

export const updateReportReviewStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => reportStatusInput.parse(input))
  .handler(async ({ data, context }) => {
    const { requireAdministrator, getServiceClient, writeReportEvent } = await import("@/lib/lost-found.server");
    const role = await requireAdministrator(context.supabase, context.userId);
    const client = await getServiceClient();
    const { error } = await client
      .from("lost_found_reports")
      .update({ status: data.status })
      .eq("id", data.reportId);
    if (error) throw new Error("The report status could not be changed.");
    await writeReportEvent(client, data.reportId, "report_status_changed", role, {
      status: data.status,
      note: data.note || null,
    });
    return { status: data.status };
  });

export const createOwnershipVerification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => createVerificationInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { requireAdministrator, getServiceClient } = await import("@/lib/lost-found.server");
    await requireAdministrator(context.supabase, context.userId);
    const client = await getServiceClient();
    const { generatePrivateVerificationQuestions } = await import("@/lib/lost-found-ai.server");
    return generatePrivateVerificationQuestions(client, data.matchId);
  });

export const reviewOwnershipVerification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => verificationReviewInput.parse(input))
  .handler(async ({ data, context }) => {
    const { requireAdministrator, getServiceClient, writeReportEvent } = await import("@/lib/lost-found.server");
    const role = await requireAdministrator(context.supabase, context.userId);
    const client = await getServiceClient();
    const { data: verification, error: verificationError } = await client
      .from("report_verifications")
      .select("id,match_id,claimant_report_id,status,submitted_answers")
      .eq("id", data.verificationId)
      .maybeSingle();
    if (verificationError || !verification) throw new Error("That ownership review is not available.");
    if (!verification.submitted_answers) throw new Error("The claimant has not submitted answers yet.");

    const reviewedAt = new Date().toISOString();
    const { error: updateError } = await client
      .from("report_verifications")
      .update({
        status: data.decision,
        reviewed_by: context.userId,
        reviewed_at: reviewedAt,
      })
      .eq("id", verification.id);
    if (updateError) throw new Error("The ownership review could not be saved.");

    const reportVerificationStatus = data.decision === "approved" ? "approved" : data.decision;
    await Promise.all([
      client
        .from("lost_found_reports")
        .update({ verification_status: reportVerificationStatus })
        .eq("id", verification.claimant_report_id),
      data.decision === "approved"
        ? client.from("report_matches").update({ review_status: "handover_ready" }).eq("id", verification.match_id)
        : Promise.resolve({ error: null }),
      writeReportEvent(client, verification.claimant_report_id, "ownership_review_completed", role, {
        decision: data.decision,
        note: data.note || null,
      }),
    ]);
    return { decision: data.decision };
  });

export const scheduleRecoveryHandover = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => scheduleRecoveryInput.parse(input))
  .handler(async ({ data, context }) => {
    const { requireStaffRole, getServiceClient, writeReportEvent } = await import("@/lib/lost-found.server");
    const role = await requireStaffRole(context.supabase, context.userId);
    const client = await getServiceClient();
    const { data: verification, error: verificationError } = await client
      .from("report_verifications")
      .select("id,claimant_report_id")
      .eq("match_id", data.matchId)
      .eq("status", "approved")
      .order("reviewed_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (verificationError || !verification) {
      throw new Error("A staff-approved ownership review is required before scheduling recovery.");
    }

    const { data: match, error: matchError } = await client
      .from("report_matches")
      .select("id,lost_report_id,found_report_id")
      .eq("id", data.matchId)
      .maybeSingle();
    if (matchError || !match) throw new Error("That candidate match is not available.");

    const { error: updateError } = await client
      .from("report_matches")
      .update({ review_status: "handover_scheduled", handover_scheduled_at: new Date().toISOString() })
      .eq("id", match.id);
    if (updateError) throw new Error("The handover could not be scheduled.");

    await Promise.all([
      client.from("lost_found_reports").update({ recovery_status: "scheduled" }).eq("id", match.lost_report_id),
      client.from("lost_found_reports").update({ recovery_status: "scheduled" }).eq("id", match.found_report_id),
      writeReportEvent(client, match.lost_report_id, "handover_scheduled", role, { note: data.note || null }),
      writeReportEvent(client, match.found_report_id, "handover_scheduled", role, { note: data.note || null }),
    ]);
    return { status: "handover_scheduled" as const };
  });

export const addCampusLocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => locationInput.parse(input))
  .handler(async ({ data, context }) => {
    const { requireAdministrator, getServiceClient } = await import("@/lib/lost-found.server");
    await requireAdministrator(context.supabase, context.userId);
    const client = await getServiceClient();
    const { data: location, error } = await client
      .from("campus_locations")
      .insert({
        name: data.name,
        building: data.building || null,
        details: data.details || null,
      })
      .select("id,name,building,details,is_active")
      .single();
    if (error || !location) throw new Error("The campus location could not be saved.");
    return location;
  });

export const setCampusLocationActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => locationActiveInput.parse(input))
  .handler(async ({ data, context }) => {
    const { requireAdministrator, getServiceClient } = await import("@/lib/lost-found.server");
    await requireAdministrator(context.supabase, context.userId);
    const client = await getServiceClient();
    const { error } = await client
      .from("campus_locations")
      .update({ is_active: data.isActive })
      .eq("id", data.locationId);
    if (error) throw new Error("The campus location could not be changed.");
    return { isActive: data.isActive };
  });

function safeObservation(value: unknown) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const observation = record["observation"];
  if (typeof observation !== "object" || observation === null || Array.isArray(observation)) return null;
  const details = observation as Record<string, unknown>;
  return {
    objectType: typeof details["object_type"] === "string" ? details["object_type"] : null,
    primaryColor: typeof details["primary_color"] === "string" ? details["primary_color"] : null,
    imageQuality: typeof details["image_quality"] === "string" ? details["image_quality"] : null,
    confidence: typeof details["analysis_confidence"] === "number" ? details["analysis_confidence"] : null,
  };
}
