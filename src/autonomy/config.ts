import { z } from "zod";

export const AutonomyMode = z.enum(["full", "gated", "manual"]);
export type AutonomyMode = z.infer<typeof AutonomyMode>;

export const AutonomyConfigSchema = z.object({
  mode: AutonomyMode.default("full"),
});
export type AutonomyConfig = z.infer<typeof AutonomyConfigSchema>;

export const DEFAULT_AUTONOMY_CONFIG: AutonomyConfig = { mode: "full" };
