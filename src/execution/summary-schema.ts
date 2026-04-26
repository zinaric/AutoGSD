import { z } from "zod";

export const PhaseSummarySchema = z.object({
  phase: z.string(),
  status: z.enum(["done", "failed"]),
  summary: z.string(),
  deferred_tests: z.array(z.string()),
  errors: z.array(z.string()),
});

export type PhaseSummary = z.infer<typeof PhaseSummarySchema>;

export const PHASE_SUMMARY_JSON_SCHEMA = {
  type: "object",
  properties: {
    phase: { type: "string" },
    status: { type: "string", enum: ["done", "failed"] },
    summary: { type: "string" },
    deferred_tests: { type: "array", items: { type: "string" } },
    errors: { type: "array", items: { type: "string" } },
  },
  required: ["phase", "status", "summary", "deferred_tests", "errors"],
  additionalProperties: false,
} as const;

export function parsePhaseSummary(raw: unknown): PhaseSummary {
  const result = PhaseSummarySchema.safeParse(raw);
  if (!result.success) {
    throw new Error(
      `Invalid PhaseSummary: ${result.error.issues.map((i) => i.message).join("; ")}`
    );
  }
  return result.data;
}
