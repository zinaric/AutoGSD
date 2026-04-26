import { readFile } from "fs/promises";
import path from "path";
import { extractPhases } from "./phases.js";
import { parseRoadmap, GsdStateSchema, RequirementsSchema } from "./schema.js";
import type { z } from "zod";
import type { RoadmapSchema } from "./schema.js";
import { logger } from "../lib/logger.js";

function resolveArtifactPath(projectPath: string, ...segments: string[]): string {
  const resolved = path.resolve(projectPath);
  return path.join(resolved, ".planning", ...segments);
}

export class ArtifactReader {
  async readRoadmap(projectPath: string): Promise<z.infer<typeof RoadmapSchema>> {
    const file = resolveArtifactPath(projectPath, "ROADMAP.md");
    logger.debug({ file }, "Reading ROADMAP.md");
    const content = await readFile(file, "utf-8");
    const raw = extractPhases(content);
    return parseRoadmap(raw);
  }

  async readGsdState(projectPath: string): Promise<z.infer<typeof GsdStateSchema>> {
    const file = resolveArtifactPath(projectPath, "STATE.md");
    logger.debug({ file }, "Reading STATE.md");
    const content = await readFile(file, "utf-8");

    // Extract basic state from markdown — "Phase: 1 of 2" or "Phase: 1"
    const phaseMatch = content.match(/Phase:\s*(\d+)/);
    const statusMatch = content.match(/Status:\s*(.+)/);

    const raw = {
      currentPhase: phaseMatch ? parseInt(phaseMatch[1]!, 10) : undefined,
      status: statusMatch ? statusMatch[1]!.trim() : undefined,
    };

    const result = GsdStateSchema.safeParse(raw);
    if (!result.success) {
      throw new Error(
        `STATE.md schema violation: ${result.error.issues.map((i) => i.message).join("; ")}`
      );
    }
    return result.data;
  }

  async readRequirements(projectPath: string): Promise<z.infer<typeof RequirementsSchema>> {
    const file = resolveArtifactPath(projectPath, "REQUIREMENTS.md");
    logger.debug({ file }, "Reading REQUIREMENTS.md");
    const content = await readFile(file, "utf-8");

    // Extract requirement items: lines matching "- [ ] **ID**: Description" or "- [x] **ID**: ..."
    const reqRegex = /^-\s+\[[ x]\]\s+\*\*([A-Z]+-\d+)\*\*[:\s]+(.+)$/gm;
    const items: Array<{ id: string; description: string }> = [];
    let match;
    while ((match = reqRegex.exec(content)) !== null) {
      items.push({ id: match[1]!, description: match[2]!.trim() });
    }

    const raw = { items };
    const result = RequirementsSchema.safeParse(raw);
    if (!result.success) {
      throw new Error(
        `REQUIREMENTS.md schema violation: ${result.error.issues.map((i) => i.message).join("; ")}`
      );
    }
    return result.data;
  }
}
