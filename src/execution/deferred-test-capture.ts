import type { DeferredTestWriter } from "../reporting/deferred-test-writer.js";
import type { DeferredTestEntry } from "../state/schema.js";
import { logger } from "../lib/logger.js";

export const TEST_CAPTURE_PATTERNS: RegExp[] = [
  /please verify/i,
  /test this/i,
  /manually check/i,
  /confirm that/i,
];

export class DeferredTestCapture {
  private readonly writer: DeferredTestWriter;

  constructor(writer: DeferredTestWriter) {
    this.writer = writer;
  }

  async scan(text: string, phase: string, gsdContext: string = ""): Promise<void> {
    if (!TEST_CAPTURE_PATTERNS.some(p => p.test(text))) return;

    const instruction = this.extractInstruction(text);

    const entry: DeferredTestEntry = {
      phase,
      instruction,
      timestamp: new Date().toISOString(),
      gsdContext,
    };

    try {
      await this.writer.append(entry);
    } catch (err: unknown) {
      logger.error({ err, phase }, "DeferredTestCapture: failed to write entry — continuing");
    }
  }

  private extractInstruction(text: string): string {
    const sentences = text.split(/[.!?\n]+/).map(s => s.trim()).filter(Boolean);
    for (const sentence of sentences) {
      if (TEST_CAPTURE_PATTERNS.some(p => p.test(sentence))) {
        return sentence;
      }
    }
    return text.trim().slice(0, 500);
  }
}
