import { describe, it, expect, vi, beforeEach } from "vitest";
import { DeferredTestCapture } from "./deferred-test-capture.js";

// Mock the logger
vi.mock("../lib/logger.js", () => ({
  logger: {
    error: vi.fn(),
    debug: vi.fn(),
    info: vi.fn(),
  },
}));

// Mock the DeferredTestWriter module (not needed for DI, but keeps imports clean)
vi.mock("../reporting/deferred-test-writer.js", () => ({
  DeferredTestWriter: vi.fn(),
}));

function makeWriter() {
  return { append: vi.fn().mockResolvedValue(undefined) };
}

describe("DeferredTestCapture", () => {
  let writer: ReturnType<typeof makeWriter>;
  let capture: DeferredTestCapture;

  beforeEach(() => {
    writer = makeWriter();
    capture = new DeferredTestCapture(writer as never);
    vi.clearAllMocks();
  });

  it("Test 1: scan() with text containing 'please verify' calls writer.append", async () => {
    await capture.scan("please verify the login form works", "phase-01");
    expect(writer.append).toHaveBeenCalledOnce();
    const entry = writer.append.mock.calls[0][0];
    expect(entry.instruction).toContain("please verify");
  });

  it("Test 2: scan() with text containing 'test this' calls writer.append", async () => {
    await capture.scan("You should test this feature manually", "phase-02");
    expect(writer.append).toHaveBeenCalledOnce();
  });

  it("Test 3: scan() with text containing 'manually check' calls writer.append", async () => {
    await capture.scan("manually check that the button is visible", "phase-03");
    expect(writer.append).toHaveBeenCalledOnce();
  });

  it("Test 4: scan() with text containing 'confirm that' calls writer.append", async () => {
    await capture.scan("confirm that the page loads correctly", "phase-04");
    expect(writer.append).toHaveBeenCalledOnce();
  });

  it("Test 5: scan() with text containing no trigger phrases does NOT call writer.append", async () => {
    await capture.scan("Everything looks great, no action needed", "phase-01");
    expect(writer.append).not.toHaveBeenCalled();
  });

  it("Test 6: scan() populates entry with correct phase, timestamp (ISO string), and gsdContext fields", async () => {
    const gsdContext = "some-gsd-context";
    await capture.scan("please verify the output", "phase-05", gsdContext);
    expect(writer.append).toHaveBeenCalledOnce();
    const entry = writer.append.mock.calls[0][0];
    expect(entry.phase).toBe("phase-05");
    expect(entry.gsdContext).toBe(gsdContext);
    expect(entry.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(typeof entry.instruction).toBe("string");
  });

  it("Test 7: scan() swallows writer errors and logs error instead of throwing", async () => {
    const { logger } = await import("../lib/logger.js");
    writer.append.mockRejectedValue(new Error("disk full"));
    await expect(
      capture.scan("please verify the UI", "phase-01")
    ).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalled();
  });
});
