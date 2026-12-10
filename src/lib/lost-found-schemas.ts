import { z } from "zod";

export const MAX_REPORT_IMAGES = 12;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export const imageViewLabels = [
  "front",
  "back",
  "left",
  "right",
  "top",
  "bottom",
  "interior",
  "close_up",
] as const;

export const reportImageInputSchema = z.object({
  clientId: z.string().uuid(),
  viewLabel: z.enum(imageViewLabels),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  byteSize: z.number().int().positive().max(MAX_IMAGE_BYTES),
});

const optionalEmailSchema = z
  .string()
  .trim()
  .max(254)
  .refine((value) => value.length === 0 || z.email().safeParse(value).success, "Enter a valid email address.");

const optionalPhoneSchema = z
  .string()
  .trim()
  .max(40)
  .refine((value) => value.length === 0 || /^[+\d().\-\s]{7,40}$/.test(value), "Enter a valid phone number.");

export const reportInputSchema = z
  .object({
    reportType: z.enum(["lost", "found"]),
    category: z.string().trim().min(2).max(80),
    objectType: z.string().trim().min(2).max(100),
    description: z.string().trim().min(10).max(1800),
    brand: z.string().trim().max(100),
    model: z.string().trim().max(100),
    primaryColor: z.string().trim().max(60),
    secondaryColors: z.array(z.string().trim().min(1).max(60)).max(8),
    material: z.string().trim().max(100),
    texture: z.string().trim().max(100),
    visibleMarkings: z.array(z.string().trim().min(1).max(100)).max(12),
    stickers: z.array(z.string().trim().min(1).max(100)).max(12),
    damages: z.array(z.string().trim().min(1).max(160)).max(12),
    distinctiveFeatures: z.array(z.string().trim().min(1).max(160)).max(12),
    visibleText: z.array(z.string().trim().min(1).max(120)).max(12),
    locationText: z.string().trim().min(2).max(180),
    occurredAt: z.string().datetime().nullable(),
    reporterEmail: optionalEmailSchema,
    reporterPhone: optionalPhoneSchema,
    finderPrivateDetails: z.string().trim().max(1500),
    images: z.array(reportImageInputSchema).max(MAX_REPORT_IMAGES),
  })
  .superRefine((report, context) => {
    if (!report.reporterEmail && !report.reporterPhone) {
      context.addIssue({
        code: "custom",
        path: ["reporterEmail"],
        message: "Add a private email address or phone number so you can be contacted.",
      });
    }

    if (report.reportType === "found" && report.finderPrivateDetails.length < 10) {
      context.addIssue({
        code: "custom",
        path: ["finderPrivateDetails"],
        message: "Add an ownership clue that is not included in the item description.",
      });
    }
  });

export const trackingInputSchema = z.object({
  reference: z.string().trim().min(8).max(24).regex(/^AC-[A-Z0-9_-]+$/),
  token: z.string().min(43).max(43).regex(/^[A-Za-z0-9_-]{43}$/),
});

export const verificationAnswersSchema = trackingInputSchema.extend({
  verificationId: z.string().uuid(),
  answers: z.array(z.string().trim().min(1).max(500)).min(1).max(6),
});

export const handoverConfirmationSchema = trackingInputSchema.extend({
  matchId: z.string().uuid(),
});

export type ReportInput = z.infer<typeof reportInputSchema>;
export type ReportImageInput = z.infer<typeof reportImageInputSchema>;
export type TrackingInput = z.infer<typeof trackingInputSchema>;
