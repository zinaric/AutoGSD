import { z } from "zod";

export const PhaseStatusSchema = z.enum(["pending", "running", "complete", "failed"]);

export const PhaseStateSchema = z.object({
  number: z.number(),
  name: z.string(),
  status: PhaseStatusSchema,
  startedAt: z.string().optional(),
  completedAt: z.string().optional(),
  error: z.string().optional(),
});

export const RunStateSchema = z.object({
  runId: z.string(),
  projectPath: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  phases: z.array(PhaseStateSchema).min(1),
  deferredTests: z.array(z.string()),
});
