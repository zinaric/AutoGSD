import { createHash } from "crypto";
import { PhaseAbortedError } from "./errors.js";

export class ConsecutiveCallGuard {
  private lastHash: string | null = null;
  private count = 0;
  private readonly max: number;

  constructor(max: number = 5) {
    this.max = max;
  }

  check(prompt: string): void {
    const hash = createHash("sha256").update(prompt).digest("hex");
    if (hash === this.lastHash) {
      this.count++;
      if (this.count >= this.max) {
        throw new PhaseAbortedError(
          `Circuit breaker: ${this.max} consecutive identical subagent calls`
        );
      }
    } else {
      this.lastHash = hash;
      this.count = 1;
    }
  }

  reset(): void {
    this.lastHash = null;
    this.count = 0;
  }
}
