export const MATCH_WEIGHTS = {
  visualFingerprint: 0.35,
  description: 0.25,
  category: 0.1,
  location: 0.15,
  timestamp: 0.1,
  distinctiveFeatures: 0.05,
} as const;

export type MatchSignal = keyof typeof MATCH_WEIGHTS;
export type MatchSignals = Record<MatchSignal, number | null>;

export interface MatchScoreResult {
  score: number | null;
  availableWeight: number;
  contradictionPenalty: number;
}

export interface FingerprintAttributes {
  object_type?: string | null;
  brand?: string | null;
  model?: string | null;
  primary_color?: string | null;
  shape?: string | null;
  distinctive_features?: string[] | null;
}

export function normalizeMatchScore(
  signals: Partial<MatchSignals>,
  contradictionCount = 0,
): MatchScoreResult {
  let availableWeight = 0;
  let weightedTotal = 0;

  for (const signal of Object.keys(MATCH_WEIGHTS) as MatchSignal[]) {
    const score = signals[signal];
    if (typeof score !== "number" || !Number.isFinite(score)) continue;

    const normalizedScore = Math.min(100, Math.max(0, score));
    const weight = MATCH_WEIGHTS[signal];
    availableWeight += weight;
    weightedTotal += normalizedScore * weight;
  }

  if (availableWeight === 0) {
    return { score: null, availableWeight: 0, contradictionPenalty: 0 };
  }

  const contradictionPenalty = Math.min(Math.max(0, contradictionCount) * 8, 24);
  const unpenalizedScore = weightedTotal / availableWeight;
  const score = Math.round(Math.max(0, unpenalizedScore - contradictionPenalty) * 10) / 10;

  return {
    score,
    availableWeight: Math.round(availableWeight * 1000) / 1000,
    contradictionPenalty,
  };
}

export function cosineSimilarity(left: number[], right: number[]): number | null {
  if (left.length === 0 || left.length !== right.length) return null;

  let dotProduct = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;

  for (let index = 0; index < left.length; index += 1) {
    const leftValue = left[index];
    const rightValue = right[index];
    if (typeof leftValue !== "number" || typeof rightValue !== "number") return null;
    if (!Number.isFinite(leftValue) || !Number.isFinite(rightValue)) return null;

    dotProduct += leftValue * rightValue;
    leftMagnitude += leftValue * leftValue;
    rightMagnitude += rightValue * rightValue;
  }

  if (leftMagnitude === 0 || rightMagnitude === 0) return null;

  const cosine = dotProduct / (Math.sqrt(leftMagnitude) * Math.sqrt(rightMagnitude));
  return Math.round(Math.min(100, Math.max(0, ((cosine + 1) / 2) * 100)) * 10) / 10;
}

export function multiViewSimilarity(left: number[][], right: number[][]): number | null {
  if (left.length === 0 || right.length === 0) return null;

  const directionalBestScores = (source: number[][], candidates: number[][]): number[] =>
    source.flatMap((sourceEmbedding) => {
      const scores = candidates
        .map((candidate) => cosineSimilarity(sourceEmbedding, candidate))
        .filter((score): score is number => score !== null);
      return scores.length === 0 ? [] : [Math.max(...scores)];
    });

  const bestScores = [
    ...directionalBestScores(left, right),
    ...directionalBestScores(right, left),
  ];
  if (bestScores.length === 0) return null;

  const average = bestScores.reduce((total, score) => total + score, 0) / bestScores.length;
  return Math.round(average * 10) / 10;
}

export function overlapSimilarity(left: string[] | null | undefined, right: string[] | null | undefined): number | null {
  const leftValues = normalizeSet(left);
  const rightValues = normalizeSet(right);
  if (leftValues.size === 0 || rightValues.size === 0) return null;

  const intersectionSize = [...leftValues].filter((value) => rightValues.has(value)).length;
  const unionSize = new Set([...leftValues, ...rightValues]).size;
  return unionSize === 0 ? null : Math.round((intersectionSize / unionSize) * 1000) / 10;
}

export function timestampSimilarity(left: string | null, right: string | null): number | null {
  if (!left || !right) return null;
  const leftTime = Date.parse(left);
  const rightTime = Date.parse(right);
  if (!Number.isFinite(leftTime) || !Number.isFinite(rightTime)) return null;

  const elapsedDays = Math.abs(leftTime - rightTime) / 86_400_000;
  return Math.round(Math.max(0, 100 - (elapsedDays / 7) * 100) * 10) / 10;
}

export function findContradictions(left: FingerprintAttributes, right: FingerprintAttributes): string[] {
  const fields: Array<[keyof FingerprintAttributes, string]> = [
    ["object_type", "object type"],
    ["brand", "brand"],
    ["model", "model"],
    ["primary_color", "primary color"],
    ["shape", "shape"],
  ];

  return fields.flatMap(([field, label]) => {
    const leftValue = normalizeValue(left[field]);
    const rightValue = normalizeValue(right[field]);
    return leftValue && rightValue && leftValue !== rightValue ? [`Different ${label}`] : [];
  });
}

function normalizeSet(values: string[] | null | undefined): Set<string> {
  return new Set((values ?? []).map(normalizeValue).filter((value): value is string => value.length > 0));
}

function normalizeValue(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase().replace(/\s+/g, " ") : "";
}
