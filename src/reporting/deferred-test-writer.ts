import { appendFile, mkdir } from "fs/promises";
import path from "path";
import type { DeferredTestEntry } from "../state/schema.js";
import { logger } from "../lib/logger.js";

export class DeferredTestWriter {
  constructor(private readonly filePath: string) {}

  async append(entry: DeferredTestEntry): Promise<void> {
    try {
      await mkdir(path.dirname(this.filePath), { recursive: true });
      await appendFile(this.filePath, JSON.stringify(entry) + "\n", "utf-8");
      logger.debug({ phase: entry.phase }, "Deferred test captured");
    } catch (err: unknown) {
      logger.error({ err, phase: entry.phase }, "Failed to write deferred test entry — continuing");
    }
  }
}
