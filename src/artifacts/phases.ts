// Matches: "### Phase 1: Foundation" or "### Phase 2.1: Hotfix" or "### **Phase 1: Foundation**"
const PHASE_HEADING_RE = /^#{2,3}\s+\*{0,2}Phase\s+([\d.]+)[:\s\-]+(.+?)\*{0,2}\s*$/;
const GOAL_RE = /^\*{0,2}Goal\*{0,2}[:\s]*(.+)$/;
const REQUIREMENTS_RE = /^\*{0,2}Requirements\*{0,2}[:\s]*(.+)$/;

interface RawPhase {
  number: number;
  name: string;
  goal: string;
  requirements: string[];
}

export function extractPhases(markdown: string): { phases: RawPhase[] } {
  const lines = markdown.split("\n");
  const phases: RawPhase[] = [];
  let current: RawPhase | null = null;

  for (const line of lines) {
    const headingMatch = line.match(PHASE_HEADING_RE);
    if (headingMatch) {
      if (current) phases.push(current);
      current = {
        number: parseFloat(headingMatch[1]!),
        // Strip trailing " - anything" description suffix from phase name
        name: headingMatch[2]!.replace(/\s*-\s*.*$/, "").trim(),
        goal: "",
        requirements: [],
      };
      continue;
    }

    if (!current) continue;

    const goalMatch = line.match(GOAL_RE);
    if (goalMatch) {
      current.goal = goalMatch[1]!.trim();
      continue;
    }

    const reqMatch = line.match(REQUIREMENTS_RE);
    if (reqMatch) {
      current.requirements = reqMatch[1]!
        .split(",")
        .map((r) => r.trim())
        .filter((r) => r.length > 0);
      continue;
    }
  }

  if (current) phases.push(current);

  return { phases };
}
