import { z } from "zod";

export const DeferredTestEntrySchema = z.object({
  phase: z.string(),
  instruction: z.string(),
  timestamp: z.string(),
  gsdContext: z.string(),
});

export type DeferredTestEntry = z.infer<typeof DeferredTestEntrySchema>;

export const RerunConfigSchema = z.object({
  phases: z.array(z.number()).optional(),
});

export type RerunConfig = z.infer<typeof RerunConfigSchema>;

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
  gatePaused: z.boolean().optional(),
});
