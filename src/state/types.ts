import type { z } from "zod";
import type {
  RunStateSchema,
  PhaseStateSchema,
  PhaseStatusSchema,
} from "./schema.js";

export type RunState = z.infer<typeof RunStateSchema>;
export type PhaseState = z.infer<typeof PhaseStateSchema>;
export type PhaseStatus = z.infer<typeof PhaseStatusSchema>;
