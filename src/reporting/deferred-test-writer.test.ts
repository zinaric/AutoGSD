import { describe, it, expect, vi, beforeEach } from "vitest";
import type { DeferredTestEntry } from "../state/schema.js";

vi.mock("fs/promises", () => ({
  appendFile: vi.fn().mockResolvedValue(undefined),
  mkdir: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/logger.js", () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
  },
}));

import { appendFile, mkdir } from "fs/promises";
import { logger } from "../lib/logger.js";
import { DeferredTestWriter } from "./deferred-test-writer.js";

function makeEntry(overrides?: Partial<DeferredTestEntry>): DeferredTestEntry {
  return {
    phase: "Phase 1",
    instruction: "test this feature",
    timestamp: "2026-01-01T00:00:00Z",
    gsdContext: "EXEC-01",
    ...overrides,
  };
}

describe("DeferredTestWriter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("Test 1: append() creates directory and writes JSON line to file", async () => {
    const writer = new DeferredTestWriter("/some/path/deferred.jsonl");
    await writer.append(makeEntry());
    expect(mkdir).toHaveBeenCalledWith("/some/path", { recursive: true });
    expect(appendFile).toHaveBeenCalledWith(
      "/some/path/deferred.jsonl",
      expect.stringContaining("Phase 1"),
      "utf-8"
    );
  });

  it("Test 2: append() called twice produces two newline-separated JSON lines", async () => {
    const writer = new DeferredTestWriter("/some/path/deferred.jsonl");
    await writer.append(makeEntry({ phase: "Phase 1" }));
    await writer.append(makeEntry({ phase: "Phase 2" }));
    expect(appendFile).toHaveBeenCalledTimes(2);
    const firstCall = (appendFile as ReturnType<typeof vi.fn>).mock.calls[0][1] as string;
    const secondCall = (appendFile as ReturnType<typeof vi.fn>).mock.calls[1][1] as string;
    expect(firstCall).toMatch(/\n$/);
    expect(secondCall).toMatch(/\n$/);
  });

  it("Test 3: append() writes entry with all four fields (phase, instruction, timestamp, gsdContext)", async () => {
    const writer = new DeferredTestWriter("/some/path/deferred.jsonl");
    const entry = makeEntry();
    await writer.append(entry);
    const written = (appendFile as ReturnType<typeof vi.fn>).mock.calls[0][1] as string;
    const parsed = JSON.parse(written.trim());
    expect(parsed).toMatchObject({
      phase: "Phase 1",
      instruction: "test this feature",
      timestamp: "2026-01-01T00:00:00Z",
      gsdContext: "EXEC-01",
    });
  });

  it("Test 4: append() logs write failure but does not throw", async () => {
    (appendFile as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("disk full"));
    const writer = new DeferredTestWriter("/some/path/deferred.jsonl");
    await expect(writer.append(makeEntry())).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalled();
  });
});
