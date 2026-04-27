import { describe, it, expect, vi, beforeEach } from "vitest";
import { ReportWriter } from "./report-writer.js";
import type { RunState } from "../state/types.js";

vi.mock("fs/promises", () => ({
  readFile: vi.fn(),
  writeFile: vi.fn().mockResolvedValue(undefined),
  mkdir: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/logger.js", () => ({
  logger: { info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

function makeState(phases: Array<{ number: number; name: string; status: string }>): RunState {
  return {
    runId: "run-test",
    projectPath: "/project",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    phases: phases as RunState["phases"],
    deferredTests: [],
  };
}

function makeJsonl(entries: Array<{ phase: string; instruction: string; timestamp?: string; gsdContext?: string }>): string {
  return entries.map(e => JSON.stringify({
    phase: e.phase,
    instruction: e.instruction,
    timestamp: e.timestamp ?? "2026-01-01T00:00:00Z",
    gsdContext: e.gsdContext ?? "",
  })).join("\n");
}

describe("ReportWriter", () => {
  let reporter: ReportWriter;

  beforeEach(async () => {
    reporter = new ReportWriter();
    vi.clearAllMocks();
    const fs = await import("fs/promises");
    (fs.writeFile as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
    (fs.mkdir as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
  });

  it("Test 1: generate() with valid JSONL produces Markdown with '## Deferred Tests' section grouped by phase", async () => {
    const fs = await import("fs/promises");
    (fs.readFile as ReturnType<typeof vi.fn>).mockResolvedValue(
      makeJsonl([
        { phase: "Phase 1", instruction: "please verify login" },
        { phase: "Phase 2", instruction: "test this button" },
      ])
    );
    const state = makeState([
      { number: 1, name: "Phase 1", status: "complete" },
      { number: 2, name: "Phase 2", status: "complete" },
    ]);
    await reporter.generate("run-001", state, "/runs/run-001");
    const writeCall = (fs.writeFile as ReturnType<typeof vi.fn>).mock.calls[0];
    const md = writeCall[1] as string;
    expect(md).toContain("## Deferred Tests");
    expect(md).toContain("### Phase 1");
    expect(md).toContain("### Phase 2");
  });

  it("Test 2: generate() numbers deferred tests sequentially across phases", async () => {
    const fs = await import("fs/promises");
    (fs.readFile as ReturnType<typeof vi.fn>).mockResolvedValue(
      makeJsonl([
        { phase: "Phase 1", instruction: "please verify login" },
        { phase: "Phase 2", instruction: "test this button" },
        { phase: "Phase 2", instruction: "confirm that form submits" },
      ])
    );
    const state = makeState([
      { number: 1, name: "Phase 1", status: "complete" },
      { number: 2, name: "Phase 2", status: "complete" },
    ]);
    await reporter.generate("run-001", state, "/runs/run-001");
    const md = (fs.writeFile as ReturnType<typeof vi.fn>).mock.calls[0][1] as string;
    expect(md).toContain("1. please verify login");
    expect(md).toContain("2. test this button");
    expect(md).toContain("3. confirm that form submits");
  });

  it("Test 3: generate() deduplicates entries within each phase by normalized instruction text", async () => {
    const fs = await import("fs/promises");
    (fs.readFile as ReturnType<typeof vi.fn>).mockResolvedValue(
      makeJsonl([
        { phase: "Phase 1", instruction: "Please Verify Login" },
        { phase: "Phase 1", instruction: "please verify login" },
        { phase: "Phase 1", instruction: "  please verify login  " },
      ])
    );
    const state = makeState([{ number: 1, name: "Phase 1", status: "complete" }]);
    await reporter.generate("run-001", state, "/runs/run-001");
    const md = (fs.writeFile as ReturnType<typeof vi.fn>).mock.calls[0][1] as string;
    // Only one entry should appear
    const matches = md.match(/\d+\. /g);
    expect(matches).toHaveLength(1);
  });

  it("Test 4: generate() includes '## Phase Status' table with phase name + status for each phase", async () => {
    const fs = await import("fs/promises");
    (fs.readFile as ReturnType<typeof vi.fn>).mockResolvedValue("");
    const state = makeState([
      { number: 1, name: "Foundation", status: "complete" },
      { number: 2, name: "Safety", status: "failed" },
    ]);
    await reporter.generate("run-001", state, "/runs/run-001");
    const md = (fs.writeFile as ReturnType<typeof vi.fn>).mock.calls[0][1] as string;
    expect(md).toContain("## Phase Status");
    expect(md).toContain("Foundation");
    expect(md).toContain("complete");
    expect(md).toContain("Safety");
    expect(md).toContain("failed");
  });

  it("Test 5: generate() handles missing JSONL file (returns report with empty deferred tests section)", async () => {
    const fs = await import("fs/promises");
    (fs.readFile as ReturnType<typeof vi.fn>).mockRejectedValue(Object.assign(new Error("ENOENT"), { code: "ENOENT" }));
    const state = makeState([{ number: 1, name: "Phase 1", status: "complete" }]);
    await expect(reporter.generate("run-001", state, "/runs/run-001")).resolves.toBeDefined();
    const md = (fs.writeFile as ReturnType<typeof vi.fn>).mock.calls[0][1] as string;
    expect(md).toContain("No deferred tests captured.");
  });

  it("Test 6: generate() writes REPORT.md to the run directory", async () => {
    const fs = await import("fs/promises");
    (fs.readFile as ReturnType<typeof vi.fn>).mockResolvedValue("");
    const state = makeState([{ number: 1, name: "Phase 1", status: "complete" }]);
    const reportPath = await reporter.generate("run-001", state, "/runs/run-001");
    expect(reportPath).toMatch(/REPORT\.md$/);
    const writeCall = (fs.writeFile as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(writeCall[0]).toMatch(/REPORT\.md$/);
  });
});
