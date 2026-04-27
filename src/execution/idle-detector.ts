export const IDLE_PATTERNS: RegExp[] = [
  /please verify/i,
  /test this/i,
  /manually check/i,
  /confirm that/i,
  /waiting for input/i,
];

export class IdleDetector {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly timeoutMs: number;
  private readonly onIdle: () => void;
  private disposed = false;

  constructor(timeoutMs: number, onIdle: () => void) {
    this.timeoutMs = timeoutMs;
    this.onIdle = onIdle;
    this.resetTimer();
  }

  onOutput(text: string): void {
    if (this.disposed) return;
    this.resetTimer();
    if (IDLE_PATTERNS.some(p => p.test(text))) {
      this.fire();
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private resetTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.fire(), this.timeoutMs);
  }

  private fire(): void {
    if (this.disposed) return;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.onIdle();
  }
}
