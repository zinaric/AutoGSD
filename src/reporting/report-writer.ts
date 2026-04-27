import { readFile, writeFile, mkdir } from "fs/promises";
import path from "path";
import type { RunState } from "../state/types.js";
import { DeferredTestEntrySchema } from "../state/schema.js";
import type { DeferredTestEntry } from "../state/schema.js";
import { logger } from "../lib/logger.js";

export class ReportWriter {
  async generate(runId: string, state: RunState, runDir: string): Promise<string> {
    const jsonlPath = path.join(runDir, "deferred-tests.jsonl");
    const reportPath = path.join(runDir, "REPORT.md");

    // Read and parse JSONL — missing file = zero entries
    const raw = await readFile(jsonlPath, "utf-8").catch(() => "");
    const entries: DeferredTestEntry[] = raw
      .split("\n")
      .filter(Boolean)
      .map(line => {
        try {
          const parsed = DeferredTestEntrySchema.safeParse(JSON.parse(line));
          return parsed.success ? parsed.data : null;
        } catch {
          return null;
        }
      })
      .filter((e): e is DeferredTestEntry => e !== null);

    // Group by phase preserving insertion order
    const byPhase = new Map<string, DeferredTestEntry[]>();
    for (const entry of entries) {
      if (!byPhase.has(entry.phase)) byPhase.set(entry.phase, []);
      byPhase.get(entry.phase)!.push(entry);
    }

    // Deduplicate within each phase by normalized instruction
    for (const [phase, phaseEntries] of byPhase) {
      const seen = new Set<string>();
      byPhase.set(phase, phaseEntries.filter(e => {
        const key = e.instruction.toLowerCase().trim();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }));
    }

    // Render Markdown
    let md = `# AutoGSD Run Report\n\n`;
    md += `**Run ID:** ${runId}\n`;
    md += `**Generated:** ${new Date().toISOString()}\n\n`;

    // Phase Status table
    md += `## Phase Status\n\n`;
    md += `| Phase | Name | Status |\n`;
    md += `|-------|------|--------|\n`;
    for (const phase of state.phases) {
      md += `| ${phase.number} | ${phase.name} | ${phase.status} |\n`;
    }
    md += `\n`;

    // Deferred Tests section
    md += `## Deferred Tests\n\n`;
    if (byPhase.size === 0) {
      md += `No deferred tests captured.\n`;
    } else {
      let counter = 1;
      for (const [phase, phaseEntries] of byPhase) {
        md += `### ${phase}\n\n`;
        for (const e of phaseEntries) {
          md += `${counter}. ${e.instruction}\n`;
          counter++;
        }
        md += `\n`;
      }
    }

    // Write report
    await mkdir(path.dirname(reportPath), { recursive: true });
    await writeFile(reportPath, md, "utf-8");
    logger.info({ runId, reportPath }, "Report written");

    return reportPath;
  }
}
