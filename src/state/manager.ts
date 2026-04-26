import { writeFile, rename, mkdir, readFile, readdir } from "fs/promises";
import path from "path";
import { RunStateSchema } from "./schema.js";
import type { RunState } from "./types.js";
import { logger } from "../lib/logger.js";

export class StateManager {
  private readonly stateDir: string;

  constructor(baseDir: string = ".autogsd") {
    this.stateDir = path.join(baseDir, "runs");
  }

  async createRun(projectPath: string, phases: Array<{ number: number; name: string }>): Promise<RunState> {
    const runId = `run-${Date.now()}`;
    const now = new Date().toISOString();
    const state: RunState = {
      runId,
      projectPath,
      createdAt: now,
      updatedAt: now,
      phases: phases.map((p) => ({
        number: p.number,
        name: p.name,
        status: "pending" as const,
      })),
      deferredTests: [],
    };
    await this.writeState(state);
    logger.info({ runId }, "Run created");
    return state;
  }

  async writeState(state: RunState): Promise<void> {
    await mkdir(this.stateDir, { recursive: true });
    const file = path.join(this.stateDir, `${state.runId}.json`);
    const tmp = `${file}.tmp`;
    await writeFile(tmp, JSON.stringify(state, null, 2), "utf-8");
    await rename(tmp, file);
    logger.debug({ runId: state.runId }, "State written atomically");
  }

  async readState(runId: string): Promise<RunState> {
    const file = path.join(this.stateDir, `${runId}.json`);
    const raw = JSON.parse(await readFile(file, "utf-8"));
    const result = RunStateSchema.safeParse(raw);
    if (!result.success) {
      throw new Error(
        `State file corrupt for ${runId}: ${result.error.issues.map((i) => i.message).join("; ")}`
      );
    }
    return result.data;
  }

  findNextIncompletePhase(state: RunState): number | null {
    const idx = state.phases.findIndex((p) => p.status === "pending" || p.status === "running");
    return idx === -1 ? null : idx;
  }

  async listRuns(): Promise<string[]> {
    try {
      const files = await readdir(this.stateDir);
      return files
        .filter((f) => f.startsWith("run-") && f.endsWith(".json"))
        .map((f) => f.replace(".json", ""));
    } catch {
      return [];
    }
  }
}
