import { describe, expect, it } from "vitest";

import { constantTimeEqual, hashTrackingToken, randomToken } from "@/lib/tracking-crypto";
import { cosineSimilarity, MATCH_WEIGHTS, normalizeMatchScore } from "@/lib/lost-found-matching";
import { reportInputSchema, type ReportInput } from "@/lib/lost-found-schemas";
import { hasAdministratorAccess } from "@/lib/lost-found.server";

function sampleReport(type: "lost" | "found", labels: ReportInput["images"][number]["viewLabel"][]): ReportInput {
  return {
    reportType: type,
    category: "Electronics",
    objectType: "wireless earbuds case",
    description: "Black wireless earbuds case with a smooth lid.",
    brand: "",
    model: "",
    primaryColor: "black",
    secondaryColors: [],
    material: "",
    texture: "",
    visibleMarkings: [],
    stickers: [],
    damages: [],
    distinctiveFeatures: [],
    visibleText: [],
    locationText: "Library entrance",
    occurredAt: null,
    reporterEmail: "reporter@example.com",
    reporterPhone: "",
    finderPrivateDetails: type === "found" ? "A small mark sits inside the lid." : "",
    images: labels.map((viewLabel, index) => ({
      clientId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      viewLabel,
      contentType: "image/jpeg",
      byteSize: 1024,
    })),
  };
}

describe("lost-and-found report rules", () => {
  it("accepts six lost-item views and four found-item views for the requested test scenario", () => {
    const lost = reportInputSchema.safeParse(
      sampleReport("lost", ["front", "back", "left", "right", "top", "bottom"]),
    );
    const found = reportInputSchema.safeParse(sampleReport("found", ["front", "back", "left", "right"]));

    expect(lost.success).toBe(true);
    expect(found.success).toBe(true);
    if (lost.success && found.success) {
      expect(lost.data.images).toHaveLength(6);
      expect(found.data.images).toHaveLength(4);
    }
  });

  it("requires private finder clues before a found-item report can be submitted", () => {
    const report = sampleReport("found", ["front"]);
    report.finderPrivateDetails = "";

    expect(reportInputSchema.safeParse(report).success).toBe(false);
  });
});

describe("weighted candidate scores", () => {
  it("uses the requested signal weights and normalizes missing evidence", () => {
    expect(MATCH_WEIGHTS).toEqual({
      visualFingerprint: 0.35,
      description: 0.25,
      category: 0.1,
      location: 0.15,
      timestamp: 0.1,
      distinctiveFeatures: 0.05,
    });

    const result = normalizeMatchScore({
      visualFingerprint: 100,
      description: 80,
      category: 100,
      location: null,
      timestamp: 60,
      distinctiveFeatures: 50,
    });

    expect(result.availableWeight).toBe(0.85);
    expect(result.score).toBe(86.5);
  });

  it("does not penalize unavailable image views and lowers confidence for contradictions", () => {
    const textOnly = normalizeMatchScore({
      visualFingerprint: null,
      description: 100,
      category: null,
      location: null,
      timestamp: null,
      distinctiveFeatures: null,
    });
    const contradictory = normalizeMatchScore(
      {
        visualFingerprint: 100,
        description: 100,
        category: 100,
        location: 100,
        timestamp: 100,
        distinctiveFeatures: 100,
      },
      1,
    );

    expect(textOnly.score).toBe(100);
    expect(contradictory.score).toBeLessThan(100);
    expect(contradictory.contradictionPenalty).toBe(8);
  });

  it("scores orthogonal image evidence as zero similarity and identical evidence as complete similarity", () => {
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
    expect(cosineSimilarity([1, 0], [1, 0])).toBe(100);
  });
});

describe("private tracking token helpers", () => {
  it("creates a high-entropy token and only exposes a fixed-size one-way hash", async () => {
    const token = randomToken();
    const hash = await hashTrackingToken(token);

    expect(token).toHaveLength(43);
    expect(hash).toHaveLength(64);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(constantTimeEqual(hash, await hashTrackingToken(token))).toBe(true);
    expect(constantTimeEqual(hash, await hashTrackingToken(`${token}x`))).toBe(false);
  });
});

describe("administrator permissions", () => {
  it("keeps broad case-review access limited to administrator roles", () => {
    expect(hasAdministratorAccess("admin")).toBe(true);
    expect(hasAdministratorAccess("coordinator")).toBe(false);
  });
});
