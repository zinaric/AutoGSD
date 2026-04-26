export class PhaseAbortedError extends Error {
  readonly phaseIndex?: number;

  constructor(message: string, phaseIndex?: number) {
    super(message);
    this.name = "PhaseAbortedError";
    if (phaseIndex !== undefined) {
      this.phaseIndex = phaseIndex;
    }
  }
}

export class RunHaltError extends Error {
  readonly phaseIndex: number;
  readonly lastState?: unknown;

  constructor(message: string, phaseIndex: number, lastState?: unknown) {
    super(message);
    this.name = "RunHaltError";
    this.phaseIndex = phaseIndex;
    this.lastState = lastState;
  }
}
