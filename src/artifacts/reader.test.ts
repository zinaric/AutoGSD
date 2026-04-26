import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { ArtifactReader } from "./reader.js";
import { writeFile, mkdir, rm } from "fs/promises";
import path from "path";

const TEST_PROJECT = path.join(process.cwd(), ".test-project-" + Date.now());
const PLANNING_DIR = path.join(TEST_PROJECT, ".planning");

const VALID_ROADMAP = `# Roadmap: Test
## Phases
### Phase 1: Foundation
**Goal**: Build the base
**Requirements**: STATE-01, STATE-02
### Phase 2: Safety
**Goal**: Add safety
**Requirements**: SAFE-01
`;

const VALID_STATE = `# Project State
Phase: 1 of 2
Status: Ready to plan
`;

const VALID_REQUIREMENTS = `# Requirements
- [ ] **STATE-01**: Run state persists to JSON
- [ ] **STATE-02**: Resume from next incomplete phase
- [x] **SAFE-01**: Max wall-time enforced
`;

describe("ArtifactReader", () => {
  let reader: ArtifactReader;

  beforeEach(async () => {
    reader = new ArtifactReader();
    await mkdir(PLANNING_DIR, { recursive: true });
  });

  afterEach(async () => {
    await rm(TEST_PROJECT, { recursive: true, force: true });
  });

  describe("readRoadmap (EXEC-04, EXEC-05)", () => {
    it("parses valid ROADMAP.md and returns typed phases", async () => {
      await writeFile(path.join(PLANNING_DIR, "ROADMAP.md"), VALID_ROADMAP, "utf-8");
      const result = await reader.readRoadmap(TEST_PROJECT);
      expect(result.phases).toHaveLength(2);
      expect(result.phases[0]!.number).toBe(1);
      expect(result.phases[0]!.name).toBe("Foundation");
      expect(result.phases[0]!.goal).toBe("Build the base");
      expect(result.phases[0]!.requirements).toContain("STATE-01");
    });

    it("throws on missing ROADMAP.md", async () => {
      await expect(reader.readRoadmap(TEST_PROJECT)).rejects.toThrow(/ENOENT|not found/i);
    });

    it("throws on ROADMAP.md with no phases", async () => {
      await writeFile(path.join(PLANNING_DIR, "ROADMAP.md"), "# Empty\nNothing here\n", "utf-8");
      await expect(reader.readRoadmap(TEST_PROJECT)).rejects.toThrow(/schema violation/i);
    });
  });

  describe("readGsdState (EXEC-04)", () => {
    it("parses valid STATE.md", async () => {
      await writeFile(path.join(PLANNING_DIR, "STATE.md"), VALID_STATE, "utf-8");
      const result = await reader.readGsdState(TEST_PROJECT);
      expect(result.currentPhase).toBe(1);
      expect(result.status).toContain("Ready");
    });
  });

  describe("readRequirements (EXEC-04)", () => {
    it("parses requirement items from REQUIREMENTS.md", async () => {
      await writeFile(path.join(PLANNING_DIR, "REQUIREMENTS.md"), VALID_REQUIREMENTS, "utf-8");
      const result = await reader.readRequirements(TEST_PROJECT);
      expect(result.items).toHaveLength(3);
      expect(result.items[0]!.id).toBe("STATE-01");
      expect(result.items[2]!.id).toBe("SAFE-01");
    });
  });

  describe("path safety", () => {
    it("resolves relative project paths without throwing", async () => {
      await writeFile(path.join(PLANNING_DIR, "ROADMAP.md"), VALID_ROADMAP, "utf-8");
      const result = await reader.readRoadmap(TEST_PROJECT);
      expect(result.phases.length).toBeGreaterThan(0);
    });
  });
});
