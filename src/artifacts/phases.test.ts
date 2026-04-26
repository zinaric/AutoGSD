import { describe, it, expect } from "vitest";
import { extractPhases } from "./phases.js";
import { parseRoadmap } from "./schema.js";

const SAMPLE_ROADMAP = `# Roadmap: TestProject

## Phases

### Phase 1: Foundation
**Goal**: Build the base layer
**Requirements**: STATE-01, STATE-02, EXEC-04

### Phase 2: Safety
**Goal**: Add safety caps
**Requirements**: SAFE-01, SAFE-02
`;

describe("extractPhases", () => {
  it("extracts phase number and name from headings", () => {
    const result = extractPhases(SAMPLE_ROADMAP);
    expect(result.phases).toHaveLength(2);
    expect(result.phases[0]!.number).toBe(1);
    expect(result.phases[0]!.name).toBe("Foundation");
    expect(result.phases[1]!.number).toBe(2);
    expect(result.phases[1]!.name).toBe("Safety");
  });

  it("extracts goal text", () => {
    const result = extractPhases(SAMPLE_ROADMAP);
    expect(result.phases[0]!.goal).toBe("Build the base layer");
  });

  it("extracts requirement IDs as array", () => {
    const result = extractPhases(SAMPLE_ROADMAP);
    expect(result.phases[0]!.requirements).toEqual(["STATE-01", "STATE-02", "EXEC-04"]);
  });

  it("handles decimal phase numbers (2.1)", () => {
    const md = "### Phase 2.1: Hotfix\n**Goal**: Fix urgent bug\n**Requirements**: FIX-01\n";
    const result = extractPhases(md);
    expect(result.phases[0]!.number).toBe(2.1);
    expect(result.phases[0]!.name).toBe("Hotfix");
  });

  it("returns empty phases array on garbage input", () => {
    const result = extractPhases("nothing relevant here");
    expect(result.phases).toEqual([]);
  });

  it("handles bold-wrapped headings", () => {
    const md =
      "### **Phase 1: Foundation** - MCP scaffold\n**Goal**: Build base\n**Requirements**: A-01\n";
    const result = extractPhases(md);
    expect(result.phases).toHaveLength(1);
  });

  it("handles multiple requirements correctly", () => {
    const result = extractPhases(SAMPLE_ROADMAP);
    expect(result.phases[1]!.requirements).toEqual(["SAFE-01", "SAFE-02"]);
  });

  it("handles phase with no requirements gracefully", () => {
    const md = "### Phase 3: Extra\n**Goal**: Do extra stuff\n";
    const result = extractPhases(md);
    expect(result.phases[0]!.requirements).toEqual([]);
  });
});

describe("parseRoadmap", () => {
  it("validates extracted phases successfully", () => {
    const raw = extractPhases(SAMPLE_ROADMAP);
    const result = parseRoadmap(raw);
    expect(result.phases).toHaveLength(2);
  });

  it("throws on empty phases array", () => {
    expect(() => parseRoadmap({ phases: [] })).toThrow(/schema violation/);
  });

  it("throws on missing required fields", () => {
    expect(() => parseRoadmap({ phases: [{ number: 1 }] })).toThrow(/schema violation/);
  });
});
