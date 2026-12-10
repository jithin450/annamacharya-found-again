import { getRequestHeader } from "@tanstack/react-start/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { constantTimeEqual, hashTrackingToken } from "@/lib/tracking-crypto";
import type { TrackingInput } from "@/lib/lost-found-schemas";

export type AppSupabaseClient = SupabaseClient<Database>;
export type ReportRow = Database["public"]["Tables"]["lost_found_reports"]["Row"];

export async function getServiceClient() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function enforceRequestLimit(
  client: AppSupabaseClient,
  action: string,
  maxRequests: number,
  windowMinutes = 60,
): Promise<void> {
  const directIp = getRequestHeader("cf-connecting-ip")?.trim();
  const forwardedIp = getRequestHeader("x-forwarded-for")
    ?.split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .at(-1);
  const ipAddress = directIp || forwardedIp;

  if (!ipAddress || ipAddress.length > 100) {
    throw new Error("This request could not be verified. Please try again later.");
  }

  const bucketKey = await hashTrackingToken(`${action}\u0000${ipAddress}`);
  const duration = Math.max(1, windowMinutes);
  const windowSize = duration * 60_000;
  const windowStart = new Date(Math.floor(Date.now() / windowSize) * windowSize).toISOString();
  const { data, error } = await client.rpc("consume_report_request_limit", {
    p_bucket_key: bucketKey,
    p_max_requests: maxRequests,
    p_window_start: windowStart,
  });

  if (error) throw new Error("Request protection is temporarily unavailable.");
  if (!data) throw new Error("Too many requests. Please wait before trying again.");
}

export async function requireStaffRole(
  client: AppSupabaseClient,
  userId: string,
): Promise<"admin" | "coordinator"> {
  const { data, error } = await client
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ["admin", "coordinator"])
    .limit(1);

  if (error) throw new Error("Administrator access could not be verified.");
  const roleRow = data?.[0];
  if (!roleRow) throw new Error("This account does not have an approved campus role.");
  return roleRow.role;
}

export async function requireAdministrator(
  client: AppSupabaseClient,
  userId: string,
): Promise<"admin"> {
  const role = await requireStaffRole(client, userId);
  if (!hasAdministratorAccess(role)) throw new Error("This action is limited to campus administrators.");
  return role;
}

export function hasAdministratorAccess(role: Database["public"]["Enums"]["app_role"]): role is "admin" {
  return role === "admin";
}

export async function getReportWithToken(
  client: AppSupabaseClient,
  credentials: TrackingInput,
): Promise<ReportRow> {
  const { data, error } = await client
    .from("lost_found_reports")
    .select("*")
    .eq("reference", credentials.reference)
    .maybeSingle();

  if (error || !data) throw new Error("The reference or private token is not valid.");

  const suppliedHash = await hashTrackingToken(credentials.token);
  if (!constantTimeEqual(data.token_hash, suppliedHash)) {
    throw new Error("The reference or private token is not valid.");
  }

  return data;
}

export async function writeReportEvent(
  client: AppSupabaseClient,
  reportId: string,
  eventType: string,
  actorRole: string,
  eventDetails: Database["public"]["Tables"]["report_events"]["Insert"]["event_details"] = {},
): Promise<void> {
  const { error } = await client.from("report_events").insert({
    report_id: reportId,
    event_type: eventType,
    actor_role: actorRole,
    event_details: eventDetails,
  });
  if (error) throw new Error("The report history could not be updated.");
}
