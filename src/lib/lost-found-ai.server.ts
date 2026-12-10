import { GatewayError, generateEmbeddings, streamResponse } from "@lovable.dev/ai-gateway";
import { z } from "zod";

import type { Database, Json } from "@/integrations/supabase/types";
import {
  cosineSimilarity,
  findContradictions,
  multiViewSimilarity,
  normalizeMatchScore,
  overlapSimilarity,
  timestampSimilarity,
} from "@/lib/lost-found-matching";
import type { AppSupabaseClient, ReportRow } from "@/lib/lost-found.server";
import { writeReportEvent } from "@/lib/lost-found.server";

const bucketName = "lost-found-evidence";
const expectedAngles = ["front", "back", "left", "right", "top", "bottom", "interior", "close_up"];

const observationSchema = z.object({
  category: z.string(),
  object_type: z.string(),
  brand: z.string().nullable(),
  model: z.string().nullable(),
  primary_color: z.string().nullable(),
  secondary_colors: z.array(z.string()),
  shape: z.string().nullable(),
  material: z.string().nullable(),
  texture: z.string().nullable(),
  visible_markings: z.array(z.string()),
  stickers: z.array(z.string()),
  scratches: z.array(z.string()),
  damages: z.array(z.string()),
  distinctive_features: z.array(z.string()),
  visible_text: z.array(z.string()),
  image_quality: z.string(),
  analysis_confidence: z.number().min(0).max(1),
});

const observationJsonSchema = {
  type: "object",
  properties: {
    category: { type: "string" },
    object_type: { type: "string" },
    brand: { type: ["string", "null"] },
    model: { type: ["string", "null"] },
    primary_color: { type: ["string", "null"] },
    secondary_colors: { type: "array", items: { type: "string" } },
    shape: { type: ["string", "null"] },
    material: { type: ["string", "null"] },
    texture: { type: ["string", "null"] },
    visible_markings: { type: "array", items: { type: "string" } },
    stickers: { type: "array", items: { type: "string" } },
    scratches: { type: "array", items: { type: "string" } },
    damages: { type: "array", items: { type: "string" } },
    distinctive_features: { type: "array", items: { type: "string" } },
    visible_text: { type: "array", items: { type: "string" } },
    image_quality: { type: "string" },
    analysis_confidence: { type: "number", minimum: 0, maximum: 1 },
  },
  required: [
    "category",
    "object_type",
    "brand",
    "model",
    "primary_color",
    "secondary_colors",
    "shape",
    "material",
    "texture",
    "visible_markings",
    "stickers",
    "scratches",
    "damages",
    "distinctive_features",
    "visible_text",
    "image_quality",
    "analysis_confidence",
  ],
  additionalProperties: false,
} as const;

const fingerprintSchema = observationSchema.extend({
  available_angles: z.array(z.string()),
  missing_angles: z.array(z.string()),
  observation_conflicts: z.array(z.string()),
});

const fingerprintJsonSchema = {
  ...observationJsonSchema,
  properties: {
    ...observationJsonSchema.properties,
    available_angles: { type: "array", items: { type: "string" } },
    missing_angles: { type: "array", items: { type: "string" } },
    observation_conflicts: { type: "array", items: { type: "string" } },
  },
  required: [
    ...observationJsonSchema.required,
    "available_angles",
    "missing_angles",
    "observation_conflicts",
  ],
} as const;

const verificationJsonSchema = {
  type: "object",
  properties: {
    questions: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 3 },
    expected_answers: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 3 },
  },
  required: ["questions", "expected_answers"],
  additionalProperties: false,
} as const;

const assessmentJsonSchema = {
  type: "object",
  properties: {
    answer_support: {
      type: "array",
      items: {
        type: "object",
        properties: {
          answer_index: { type: "integer" },
          support: { type: "string", enum: ["strong", "partial", "none", "uncertain"] },
        },
        required: ["answer_index", "support"],
        additionalProperties: false,
      },
    },
    uncertain: { type: "boolean" },
  },
  required: ["answer_support", "uncertain"],
  additionalProperties: false,
} as const;

type Observation = z.infer<typeof observationSchema>;
type Fingerprint = z.infer<typeof fingerprintSchema>;
type ReportImageRow = Database["public"]["Tables"]["report_images"]["Row"];
type MatchRow = Database["public"]["Tables"]["report_matches"]["Row"];

export async function analyzeReportImage(
  client: AppSupabaseClient,
  report: ReportRow,
  imageId: string,
): Promise<{ status: "complete" | "processing"; observation?: Observation }> {
  const { data: image, error: imageError } = await client
    .from("report_images")
    .select("*")
    .eq("id", imageId)
    .eq("report_id", report.id)
    .maybeSingle();

  if (imageError || !image) throw new Error("This photo is not part of the tracked report.");
  if (image.analysis_status === "complete" && image.per_image_analysis) {
    const savedObservation = parseStoredObservation(image.per_image_analysis);
    if (!savedObservation) throw new Error("This saved photo analysis needs staff review.");
    return { status: "complete", observation: savedObservation };
  }
  if (image.analysis_status === "processing") return { status: "processing" };

  const { data: claimedImage } = await client
    .from("report_images")
    .update({ analysis_status: "processing", analysis_error: null })
    .eq("id", image.id)
    .eq("report_id", report.id)
    .in("analysis_status", ["pending", "failed"])
    .select("*")
    .maybeSingle();

  if (!claimedImage) return { status: "processing" };

  let observation: Observation | null = readObservation(image.per_image_analysis) ?? null;

  try {
    const { data: signedFile, error: signedFileError } = await client.storage
      .from(bucketName)
      .createSignedUrl(image.object_path, 900);

    if (signedFileError || !signedFile?.signedUrl) {
      throw new Error("The private photo could not be prepared for analysis.");
    }

    if (!observation) {
      const responseStream = await streamResponse({
        model: "openai/gpt-6.1-sol",
        input: [
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text: `Inspect only the real object visible in this single photograph, labeled ${image.view_label}. Return JSON only. Do not infer a view that is not shown. Never invent a brand, model, serial number, color, marking, sticker, scratch, damage, or readable text. Use null or an empty list when uncertain. Report text only when clearly legible. Confidence must reflect this photograph alone.`,
              },
              { type: "input_image", image_url: signedFile.signedUrl, detail: "high" },
            ],
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "item_photo_observation",
            strict: true,
            schema: observationJsonSchema,
          },
        },
      });

      observation = observationSchema.parse(JSON.parse(await readResponseText(responseStream)));
      const { error: saveObservationError } = await client
        .from("report_images")
        .update({
          per_image_analysis: {
            view_label: image.view_label,
            observation,
          },
        })
        .eq("id", image.id)
        .eq("report_id", report.id);

      if (saveObservationError) throw new Error("The photo observations could not be saved.");
    }

    const embeddingResponse = await generateEmbeddings({
      model: "google/gemini-embedding-2",
      input: [
        {
          content: [{ type: "image_url", image_url: signedFile.signedUrl }],
        },
      ],
    });
    const imageEmbedding = toNumberArray(embeddingResponse.data[0]?.embedding);
    if (!imageEmbedding) throw new Error("The image similarity model returned no usable visual vector.");

    const { error: saveImageError } = await client
      .from("report_images")
      .update({
        per_image_analysis: {
          view_label: image.view_label,
          observation,
          image_embedding: imageEmbedding,
        },
        analysis_status: "complete",
        analysis_error: null,
      })
      .eq("id", image.id)
      .eq("report_id", report.id);

    if (saveImageError) throw new Error("The photo analysis could not be saved.");
    return { status: "complete", observation };
  } catch (error) {
    await client
      .from("report_images")
      .update({
        analysis_status: "failed",
        analysis_error: "Visual analysis did not complete.",
      })
      .eq("id", image.id)
      .eq("report_id", report.id);
    throw safeAiError(error, "The photo is saved, but visual analysis did not finish. You can retry it later.");
  }
}

export async function buildFingerprintAndMatches(
  client: AppSupabaseClient,
  report: ReportRow,
): Promise<{ fingerprint: Fingerprint; matchCount: number }> {
  const { data: images, error: imageError } = await client
    .from("report_images")
    .select("*")
    .eq("report_id", report.id)
    .order("created_at", { ascending: true })
    .limit(12);

  if (imageError) throw new Error("The report photos could not be read.");
  const reportImages = images ?? [];

  if (reportImages.some((image) => image.analysis_status !== "complete")) {
    return {
      fingerprint: fingerprintSchema.parse({
        ...manualOnlyFingerprint(report),
        available_angles: reportImages.map((image) => image.view_label),
      }),
      matchCount: 0,
    };
  }

  const observations = reportImages.flatMap((image) => {
    const observation = readObservation(image.per_image_analysis);
    return observation ? [observation] : [];
  });
  const availableAngles = [...new Set(reportImages.map((image) => image.view_label))];
  const missingAngles = expectedAngles.filter((angle) => !availableAngles.includes(angle));
  const textEmbedding = await createTextEmbedding(report);

  let fingerprint: Fingerprint;
  if (observations.length === 0) {
    fingerprint = fingerprintSchema.parse({
      ...manualOnlyFingerprint(report),
      available_angles: [],
      missing_angles: expectedAngles,
      image_quality: "no_images",
      analysis_confidence: 0,
      observation_conflicts: [],
    });
  } else {
    const responseStream = await streamResponse({
      model: "openai/gpt-6.1-sol",
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: `Combine these separately analyzed real photographs into one visual fingerprint. Preserve unknown values as null or empty arrays. Do not add a brand, model, serial number, color, material, text, marking, or feature unless at least one supplied observation supports it. If observations conflict, leave the disputed attribute unknown and list the conflict. Do not claim any unprovided view was photographed. The actual uploaded view labels are: ${JSON.stringify(availableAngles)}. Per-photo observations: ${JSON.stringify(observations)}.`,
            },
          ],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "consolidated_visual_fingerprint",
          strict: true,
          schema: fingerprintJsonSchema,
        },
      },
    });

    const generatedFingerprint = fingerprintSchema.parse(JSON.parse(await readResponseText(responseStream)));
    const deterministicConflicts = findObservationConflicts(observations);
    fingerprint = {
      ...generatedFingerprint,
      available_angles: availableAngles,
      missing_angles: missingAngles,
      observation_conflicts: [...new Set([...generatedFingerprint.observation_conflicts, ...deterministicConflicts])],
    };
  }

  const privateFingerprint = {
    ...fingerprint,
    text_embedding: textEmbedding,
  };
  const { error: reportUpdateError } = await client
    .from("lost_found_reports")
    .update({
      visual_fingerprint: privateFingerprint,
      image_quality: fingerprint.image_quality,
      analysis_confidence: fingerprint.analysis_confidence,
      status: "analysed",
    })
    .eq("id", report.id);

  if (reportUpdateError) throw new Error("The report fingerprint could not be saved.");

  const matchCount = await rankCandidateMatches(client, {
    ...report,
    status: "analysed",
    visual_fingerprint: privateFingerprint,
  });

  await writeReportEvent(client, report.id, "visual_fingerprint_completed", "system", {
    analysed_photos: observations.length,
    available_angles: availableAngles,
    missing_angles: missingAngles,
    candidate_count: matchCount,
  });

  return { fingerprint, matchCount };
}

export async function generatePrivateVerificationQuestions(
  client: AppSupabaseClient,
  matchId: string,
): Promise<{ verificationId: string; questions: string[] }> {
  const { data: match, error: matchError } = await client
    .from("report_matches")
    .select("*")
    .eq("id", matchId)
    .maybeSingle();
  if (matchError || !match) throw new Error("That candidate match is not available.");

  const [{ data: lostReport, error: lostError }, { data: foundReport, error: foundError }] = await Promise.all([
    client.from("lost_found_reports").select("*").eq("id", match.lost_report_id).maybeSingle(),
    client.from("lost_found_reports").select("*").eq("id", match.found_report_id).maybeSingle(),
  ]);
  if (lostError || foundError || !lostReport || !foundReport) {
    throw new Error("The report details could not be read.");
  }
  if (!foundReport.finder_private_details || foundReport.finder_private_details.trim().length < 10) {
    throw new Error("This found report has no private ownership clues for safe verification.");
  }

  const responseStream = await streamResponse({
    model: "openai/gpt-6.1-sol",
    input: [
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: `Write three short ownership questions using only these private clues provided by the finder: ${foundReport.finder_private_details}. The claimant can already see their own lost-item description: ${lostReport.description}. Do not repeat, paraphrase, or reveal the answer in any question. Avoid serial numbers and personal identity details. Keep expected answers private; this result is saved for server-side review and is never returned to the claimant. Return three questions and their corresponding hidden expected answers in the same order.`,
          },
        ],
      },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "private_ownership_questions",
        strict: true,
        schema: verificationJsonSchema,
      },
    },
  });

  const questionData = z
    .object({
      questions: z.array(z.string().trim().min(4).max(220)).length(3),
      expected_answers: z.array(z.string().trim().min(1).max(300)).length(3),
    })
    .parse(JSON.parse(await readResponseText(responseStream)));

  const { data: verification, error: verificationError } = await client
    .from("report_verifications")
    .insert({
      match_id: match.id,
      claimant_report_id: lostReport.id,
      questions: questionData.questions,
      expected_answers: questionData.expected_answers,
      status: "questions_ready",
    })
    .select("id")
    .single();

  if (verificationError || !verification) throw new Error("Private verification could not be started.");

  await Promise.all([
    client.from("report_matches").update({ review_status: "verification_pending" }).eq("id", match.id),
    client
      .from("lost_found_reports")
      .update({ verification_status: "questions_ready" })
      .eq("id", lostReport.id),
    writeReportEvent(client, lostReport.id, "ownership_questions_created", "admin", { match_id: match.id }),
    writeReportEvent(client, foundReport.id, "ownership_questions_created", "admin", { match_id: match.id }),
  ]);

  return { verificationId: verification.id, questions: questionData.questions };
}

export async function assessOwnershipAnswers(
  client: AppSupabaseClient,
  verificationId: string,
  answers: string[],
): Promise<void> {
  const { data: verification, error } = await client
    .from("report_verifications")
    .select("*")
    .eq("id", verificationId)
    .maybeSingle();
  if (error || !verification) throw new Error("This verification is no longer available.");

  const expectedAnswers = stringArray(verification.expected_answers);
  const questions = stringArray(verification.questions);
  if (expectedAnswers.length !== questions.length || answers.length !== questions.length) {
    throw new Error("Answer every ownership question before submitting.");
  }

  const responseStream = await streamResponse({
    model: "openai/gpt-6.1-sol",
    input: [
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: `Compare the claimant's answers with the hidden finder-provided answers. Questions: ${JSON.stringify(questions)}. Hidden expected answers: ${JSON.stringify(expectedAnswers)}. Claimant answers: ${JSON.stringify(answers)}. Return only per-answer support labels (strong, partial, none, uncertain) and whether a human should consider the result uncertain. Never write the hidden expected answer or a correction into the response. This assessment is only a signal for authorized staff; it is not proof of ownership.`,
          },
        ],
      },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "ownership_answer_assessment",
        strict: true,
        schema: assessmentJsonSchema,
      },
    },
  });

  const assessment = z
    .object({
      answer_support: z
        .array(z.object({ answer_index: z.number().int().min(0), support: z.enum(["strong", "partial", "none", "uncertain"]) }))
        .length(questions.length),
      uncertain: z.boolean(),
    })
    .parse(JSON.parse(await readResponseText(responseStream)));

  const { error: updateError } = await client
    .from("report_verifications")
    .update({
      submitted_answers: answers,
      assessment,
      status: "pending_admin_review",
    })
    .eq("id", verification.id);
  if (updateError) throw new Error("Your answers could not be submitted for staff review.");

  await Promise.all([
    client
      .from("lost_found_reports")
      .update({ verification_status: "pending_admin_review" })
      .eq("id", verification.claimant_report_id),
    writeReportEvent(client, verification.claimant_report_id, "ownership_answers_submitted", "reporter", {
      match_id: verification.match_id,
    }),
  ]);
}

function safeAiError(error: unknown, fallback: string): Error {
  if (error instanceof GatewayError) {
    if (error.httpStatus === 402) return new Error("AI analysis is paused because workspace credits need attention.");
    if (error.httpStatus === 429) return new Error("AI analysis is busy. Please wait before trying again.");
    if (error.httpStatus === 403) return new Error("AI analysis is not available for this request right now.");
  }
  return new Error(fallback);
}

async function readResponseText(stream: Awaited<ReturnType<typeof streamResponse>>): Promise<string> {
  let output = "";
  for await (const event of stream) {
    if (event.type === "response.output_text.delta") output += event.delta;
  }
  if (!output) throw new Error("The visual-analysis service returned no structured result.");
  return output;
}

async function createTextEmbedding(report: ReportRow): Promise<number[] | null> {
  try {
    const response = await generateEmbeddings({
      model: "google/gemini-embedding-2",
      input: [
        {
          content: [
            {
              type: "text",
              text: [
                `Category: ${report.category}`,
                `Item type: ${report.object_type}`,
                `Description: ${report.description}`,
                `Brand: ${report.brand ?? "unknown"}`,
                `Model: ${report.model ?? "unknown"}`,
                `Color: ${report.primary_color ?? "unknown"}`,
                `Location: ${report.location_text}`,
              ].join("\n"),
            },
          ],
        },
      ],
    });
    return toNumberArray(response.data[0]?.embedding);
  } catch (error) {
    throw safeAiError(error, "The item description could not be prepared for matching.");
  }
}

async function rankCandidateMatches(client: AppSupabaseClient, report: ReportRow): Promise<number> {
  const oppositeType = report.report_type === "lost" ? "found" : "lost";
  const { data: candidates, error: candidateError } = await client
    .from("lost_found_reports")
    .select("*")
    .eq("report_type", oppositeType)
    .neq("status", "recovered")
    .order("created_at", { ascending: false })
    .limit(100);

  if (candidateError) throw new Error("Potential matches could not be ranked.");
  const otherReports = candidates ?? [];
  if (otherReports.length === 0) return 0;

  const candidateIds = otherReports.map((candidate) => candidate.id);
  const { data: imageRows, error: imagesError } = await client
    .from("report_images")
    .select("report_id,per_image_analysis")
    .in("report_id", candidateIds)
    .limit(1200);
  if (imagesError) throw new Error("Potential photo evidence could not be read.");

  const imagesByReport = new Map<string, number[][]>();
  for (const image of imageRows ?? []) {
    const vector = readImageEmbedding(image.per_image_analysis);
    if (!vector) continue;
    const vectors = imagesByReport.get(image.report_id) ?? [];
    vectors.push(vector);
    imagesByReport.set(image.report_id, vectors);
  }

  const currentFingerprint = recordFromJson(report.visual_fingerprint);
  const currentImages = await readReportImageVectors(client, report.id);
  const currentTextEmbedding = readEmbedding(currentFingerprint["text_embedding"]);
  const currentFeatures = stringArray(currentFingerprint["distinctive_features"]);

  let savedCount = 0;
  for (const candidate of otherReports) {
    const candidateFingerprint = recordFromJson(candidate.visual_fingerprint);
    const candidateFeatures = stringArray(candidateFingerprint["distinctive_features"]);
    const conflicts = findContradictions(
      fingerprintAttributes(currentFingerprint),
      fingerprintAttributes(candidateFingerprint),
    );
    const categoryScore = compareCategory(report, candidate);
    const signals = {
      visualFingerprint: multiViewSimilarity(currentImages, imagesByReport.get(candidate.id) ?? []),
      description: cosineSimilarity(currentTextEmbedding, readEmbedding(candidateFingerprint["text_embedding"])),
      category: categoryScore,
      location: overlapSimilarity(report.location_text.split(/[\s,./-]+/), candidate.location_text.split(/[\s,./-]+/)),
      timestamp: timestampSimilarity(report.occurred_at, candidate.occurred_at),
      distinctiveFeatures: overlapSimilarity(currentFeatures, candidateFeatures),
    };
    const result = normalizeMatchScore(signals, conflicts.length);
    if (result.score === null) continue;

    const lostReportId = report.report_type === "lost" ? report.id : candidate.id;
    const foundReportId = report.report_type === "found" ? report.id : candidate.id;
    const matchingCharacteristics = buildAgreements(report, candidate, currentFingerprint, candidateFingerprint);
    const missingEvidence = buildMissingEvidence(signals, reportImagesCount(currentImages), imagesByReport.get(candidate.id)?.length ?? 0);
    const explanation = buildExplanation(signals, result.availableWeight, matchingCharacteristics, conflicts, missingEvidence);
    const upsertResult = await client.from("report_matches").upsert(
      {
        lost_report_id: lostReportId,
        found_report_id: foundReportId,
        visual_score: signals.visualFingerprint,
        description_score: signals.description,
        category_score: signals.category,
        location_score: signals.location,
        timestamp_score: signals.timestamp,
        distinctive_feature_score: signals.distinctiveFeatures,
        overall_score: result.score,
        matching_characteristics: matchingCharacteristics,
        contradictory_characteristics: conflicts,
        missing_evidence: missingEvidence,
        explanation,
        review_status: "pending",
      },
      { onConflict: "lost_report_id,found_report_id" },
    );

    if (upsertResult.error) throw new Error("A potential match could not be saved.");
    savedCount += 1;
  }

  return savedCount;
}

async function readReportImageVectors(client: AppSupabaseClient, reportId: string): Promise<number[][]> {
  const { data, error } = await client
    .from("report_images")
    .select("per_image_analysis")
    .eq("report_id", reportId)
    .eq("analysis_status", "complete")
    .limit(12);
  if (error) return [];
  return (data ?? []).flatMap((image) => {
    const vector = readImageEmbedding(image.per_image_analysis);
    return vector ? [vector] : [];
  });
}

function reportImagesCount(vectors: number[][]): number {
  return vectors.length;
}

function manualOnlyFingerprint(report: ReportRow): Fingerprint {
  return {
    category: report.category,
    object_type: report.object_type,
    brand: report.brand,
    model: report.model,
    primary_color: report.primary_color,
    secondary_colors: report.secondary_colors,
    shape: null,
    material: report.material,
    texture: report.texture,
    visible_markings: report.visible_markings,
    stickers: report.stickers,
    scratches: [],
    damages: report.damages,
    distinctive_features: report.distinctive_features,
    visible_text: report.visible_text,
    image_quality: "no_images",
    analysis_confidence: 0,
    available_angles: [],
    missing_angles: expectedAngles,
    observation_conflicts: [],
  };
}

function findObservationConflicts(observations: Observation[]): string[] {
  const fields: Array<[keyof Observation, string]> = [
    ["brand", "brand"],
    ["model", "model"],
    ["primary_color", "primary color"],
    ["shape", "shape"],
  ];

  return fields.flatMap(([field, label]) => {
    const distinct = new Set(
      observations
        .map((observation) => observation[field])
        .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
        .map((value) => value.trim().toLowerCase()),
    );
    return distinct.size > 1 ? [`Photos disagree on ${label}.`] : [];
  });
}

function parseStoredObservation(value: Json): Observation | undefined {
  const record = recordFromJson(value);
  return readObservation(record["observation"]);
}

function readObservation(value: unknown): Observation | undefined {
  const result = observationSchema.safeParse(value);
  return result.success ? result.data : undefined;
}

function readImageEmbedding(value: Json | null): number[] | null {
  return toNumberArray(recordFromJson(value)["image_embedding"]);
}

function recordFromJson(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function readEmbedding(value: unknown): number[] {
  return toNumberArray(value) ?? [];
}

function toNumberArray(value: unknown): number[] | null {
  if (Array.isArray(value)) {
    return value.every((item) => typeof item === "number" && Number.isFinite(item))
      ? value as number[]
      : null;
  }
  if (typeof value !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return toNumberArray(parsed);
  } catch {
    return null;
  }
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function fingerprintAttributes(value: Record<string, unknown>) {
  return {
    object_type: stringValue(value["object_type"]),
    brand: stringValue(value["brand"]),
    model: stringValue(value["model"]),
    primary_color: stringValue(value["primary_color"]),
    shape: stringValue(value["shape"]),
    distinctive_features: stringArray(value["distinctive_features"]),
  };
}

function compareCategory(left: ReportRow, right: ReportRow): number | null {
  if (!left.category || !right.category) return null;
  if (normalize(left.category) !== normalize(right.category)) return 0;
  return normalize(left.object_type) === normalize(right.object_type) ? 100 : 80;
}

function buildAgreements(
  leftReport: ReportRow,
  rightReport: ReportRow,
  leftFingerprint: Record<string, unknown>,
  rightFingerprint: Record<string, unknown>,
): string[] {
  const agreements: string[] = [];
  if (normalize(leftReport.category) === normalize(rightReport.category)) agreements.push("Same item category");
  if (normalize(leftReport.object_type) === normalize(rightReport.object_type)) agreements.push("Same described item type");
  if (sameValue(leftFingerprint["brand"], rightFingerprint["brand"])) agreements.push("Brand agrees");
  if (sameValue(leftFingerprint["primary_color"], rightFingerprint["primary_color"])) agreements.push("Primary color agrees");
  const sharedFeatures = overlapSimilarity(
    stringArray(leftFingerprint["distinctive_features"]),
    stringArray(rightFingerprint["distinctive_features"]),
  );
  if (sharedFeatures !== null && sharedFeatures > 0) agreements.push("Distinctive features overlap");
  return agreements;
}

function buildMissingEvidence(signals: Record<string, number | null>, leftImageCount: number, rightImageCount: number): string[] {
  const missing: string[] = [];
  if (signals["visualFingerprint"] === null) missing.push("Visual embedding evidence is unavailable.");
  if (leftImageCount === 0) missing.push("The current report has no analyzed photos.");
  if (rightImageCount === 0) missing.push("The candidate report has no analyzed photos.");
  if (signals["description"] === null) missing.push("Description embeddings are unavailable.");
  if (signals["location"] === null) missing.push("Location details are incomplete.");
  if (signals["timestamp"] === null) missing.push("One or both item times are unknown.");
  if (signals["distinctiveFeatures"] === null) missing.push("Distinctive-feature evidence is incomplete.");
  return [...new Set(missing)];
}

function buildExplanation(
  signals: Record<string, number | null>,
  availableWeight: number,
  agreements: string[],
  conflicts: string[],
  missing: string[],
): string {
  const signalNames: Record<string, string> = {
    visualFingerprint: "visual fingerprint",
    description: "description",
    category: "category",
    location: "location",
    timestamp: "time",
    distinctiveFeatures: "distinctive features",
  };
  const used = Object.entries(signals)
    .filter(([, value]) => typeof value === "number")
    .map(([key, value]) => `${signalNames[key] ?? key}: ${Math.round(value ?? 0)}%`);
  return [
    `Ranked with ${Math.round(availableWeight * 100)}% of the requested evidence weights available.`,
    used.length ? `Signals: ${used.join("; ")}.` : "No comparison signals were available.",
    agreements.length ? `Agreements: ${agreements.join("; ")}.` : "No distinctive agreements were confirmed.",
    conflicts.length ? `Conflicts: ${conflicts.join("; ")}.` : "No direct physical contradiction was identified.",
    missing.length ? `Missing evidence: ${missing.join("; ")}` : "No major evidence gaps were identified.",
    "This ranking is a lead for human review, not proof of ownership.",
  ].join(" ");
}

function sameValue(left: unknown, right: unknown): boolean {
  const first = stringValue(left);
  const second = stringValue(right);
  return first !== null && second !== null && normalize(first) === normalize(second);
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}
