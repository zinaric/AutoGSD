import { z } from "zod";

export const PhaseSchema = z.object({
  number: z.number(),
  name: z.string(),
  goal: z.string(),
  requirements: z.array(z.string()),
});

export const RoadmapSchema = z.object({
  phases: z.array(PhaseSchema).min(1),
});

export const RequirementItemSchema = z.object({
  id: z.string(),
  description: z.string(),
  phase: z.number().optional(),
});

export const RequirementsSchema = z.object({
  items: z.array(RequirementItemSchema),
});

export const GsdStateSchema = z.object({
  currentPhase: z.number().optional(),
  status: z.string().optional(),
});

export function parseRoadmap(raw: unknown): z.infer<typeof RoadmapSchema> {
  const result = RoadmapSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(
      `ROADMAP.md schema violation: ${result.error.issues.map((i) => i.message).join("; ")}`
    );
  }
  return result.data;
}
