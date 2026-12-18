/**
 * Parses the free-form markdown investigation written by the Groq model into
 * the sections the backend prompt asks for. The backend does NOT return
 * structured fields, so everything here is best-effort and conservative:
 *
 *  - Values are only ever COPIED from the model's text, never inferred.
 *  - Confidence is only taken where the model wrote one of the exact labels
 *    High / Medium / Low in an explicit place. Nothing is averaged or guessed.
 *  - When a section can't be found we say so, and the full original text is
 *    always available in the UI.
 */

export type SectionKey =
  | "summary"
  | "evidence"
  | "rootCause"
  | "confidence"
  | "actions"
  | "missing"
  | "verification"
  | "failedFixes"
  | "other";

export interface ReportSection {
  key: SectionKey;
  heading: string;
  body: string;
}

export type ConfidenceLevel = "High" | "Medium" | "Low";

export interface Hypothesis {
  /** "A", "B", "1"… as written by the model, if any. */
  label: string | null;
  title: string;
  /** Prose body when the hypothesis was written as a paragraph rather than a table row. */
  body: string | null;
  supporting: string | null;
  refuting: string | null;
  /** Exact label from the model for THIS hypothesis, or null. */
  confidence: ConfidenceLevel | null;
  /** The raw confidence cell/phrase, when present but not a single exact label. */
  confidenceRaw: string | null;
  extra: { name: string; value: string }[];
}

export interface RankedAction {
  /** Priority exactly as the model wrote it ("1", "P1", …) or the list position. */
  priority: string;
  action: string;
  rationale: string | null;
  extra: { name: string; value: string }[];
}

export interface FailedFixItem {
  fix: string;
  /** Normalised incident id (e.g. INC-001) if the model named one. */
  incident: string | null;
  outcome: string | null;
}

export interface ParsedReport {
  sections: ReportSection[];
  byKey: Partial<Record<SectionKey, ReportSection>>;
  /** Overall confidence, ONLY if the model explicitly stated a single one. */
  confidence: ConfidenceLevel | null;
  hypotheses: Hypothesis[];
  /** Hypothesis label the model explicitly called most likely ("Most likely hypothesis: A"). */
  mostLikely: string | null;
  /** Root-cause text that isn't part of a hypothesis table (notes, caveats). */
  rootCauseNotes: string;
  /** Action text in the model's order (kept for counts). */
  actions: string[];
  actionItems: RankedAction[];
  missing: string[];
  failedFixes: string[];
  failedFixItems: FailedFixItem[];
  /** True when we recognised enough of the expected structure to trust the layout. */
  structured: boolean;
}

/* ------------------------------------------------------------------ */
/* Section splitting                                                   */
/* ------------------------------------------------------------------ */

// Order matters: the first matching rule wins.
const RULES: [SectionKey, RegExp][] = [
  ["failedFixes", /fail(ed)?\s+(fix|remediation|attempt)|previous(ly)?\s+(attempted|failed|tried)|what\s+didn.?t\s+work/i],
  // "Missing Information (Needed to Confirm Root Cause)" must not be read as root cause.
  ["missing", /^missing|evidence\s+gaps?|open\s+questions|information\s+needed/i],
  ["confidence", /confidence/i],
  ["rootCause", /root[\s-]*cause|hypothes[ie]s|probable\s+cause/i],
  ["actions", /recommend|action|next\s+step|remediation/i],
  ["missing", /missing/i],
  ["verification", /verif/i],
  ["evidence", /evidence|historical|prior\s+incident|similar\s+incident/i],
  ["summary", /summary|overview|current\s+incident/i],
];

function classify(heading: string): SectionKey {
  for (const [key, re] of RULES) if (re.test(heading)) return key;
  return "other";
}

function cleanHeading(raw: string): string {
  return raw
    .replace(/\*\*/g, "")
    .replace(/^\s*(\d+[.)]|[IVX]+\.)\s*/, "")
    .replace(/[:：]\s*$/, "")
    .trim();
}

const MD_HEADING = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/;
// "**Heading**", "1. **Heading**:", "**Heading:** inline text"
const BOLD_HEADING = /^\s{0,3}(?:\d+[.)]\s*)?\*\*([^*]{2,80}?)\*\*\s*:?\s*(.*)$/;

export function parseReport(markdown: string): ParsedReport {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const sections: ReportSection[] = [];
  let current: ReportSection | null = null;
  const preamble: string[] = [];

  const open = (heading: string, originalLine: string, firstLine: string, inlineBold: boolean) => {
    const h = cleanHeading(heading);
    const key = classify(h);
    // A repeated known section (e.g. "**Most likely hypothesis:** A" inside the
    // root-cause section) continues the first one instead of splitting it.
    const existing = key !== "other" ? sections.find((s) => s.key === key) : undefined;
    if (existing) {
      existing.body += (inlineBold ? originalLine : `**${h}**`) + "\n";
      current = existing;
      return;
    }
    current = { key, heading: h, body: firstLine ? firstLine + "\n" : "" };
    sections.push(current);
  };

  for (const line of lines) {
    const md = MD_HEADING.exec(line);
    if (md?.[1]) {
      open(md[1], line, "", false);
      continue;
    }
    const bold = BOLD_HEADING.exec(line);
    // A bold line only counts as a heading if it names a section we expect,
    // otherwise it is probably emphasis inside a paragraph or list.
    if (bold?.[1] && classify(cleanHeading(bold[1])) !== "other" && !/^\s*[-*]\s/.test(line)) {
      const rest = bold[2]?.trim() ?? "";
      open(bold[1], line, rest, rest.length > 0);
      continue;
    }
    if (current) (current as ReportSection).body += line + "\n";
    else preamble.push(line);
  }

  for (const s of sections) s.body = trimRules(s.body);
  const pre = trimRules(preamble.join("\n"));
  if (pre) sections.unshift({ key: "other", heading: "", body: pre });

  const byKey: ParsedReport["byKey"] = {};
  for (const s of sections) if (s.key !== "other" && !byKey[s.key]) byKey[s.key] = s;

  const recognised = Object.keys(byKey).length;
  const rc = byKey.rootCause ? parseHypotheses(byKey.rootCause.body) : { hypotheses: [], notes: "", mostLikely: null };
  const actionItems = byKey.actions ? parseActions(byKey.actions.body) : [];
  const failedFixItems = byKey.failedFixes ? parseFailedFixes(byKey.failedFixes.body) : [];

  return {
    sections,
    byKey,
    confidence: extractOverallConfidence(byKey.confidence?.body ?? null, markdown, rc.hypotheses.length > 1),
    hypotheses: rc.hypotheses,
    mostLikely: rc.mostLikely,
    rootCauseNotes: rc.notes,
    actions: actionItems.map((a) => a.action),
    actionItems,
    missing: byKey.missing ? listOrTableItems(byKey.missing.body) : [],
    failedFixes: failedFixItems.map((f) => f.fix),
    failedFixItems,
    structured: recognised >= 3,
  };
}

function trimRules(s: string): string {
  return s.replace(/^(\s*(-{3,}|\*{3,}|_{3,})\s*\n)+/, "").replace(/(\n\s*(-{3,}|\*{3,}|_{3,})\s*)+\s*$/, "").trim();
}

/* ------------------------------------------------------------------ */
/* Confidence                                                          */
/* ------------------------------------------------------------------ */

const LABEL_RE = /\b(High|Medium|Low)\b/gi;

function normaliseLabel(v: string): ConfidenceLevel {
  const l = v.toLowerCase();
  return l === "high" ? "High" : l === "medium" ? "Medium" : "Low";
}

/** The single exact label in `text`, or null if there are none or several different ones. */
export function singleLabel(text: string | null | undefined): ConfidenceLevel | null {
  if (!text) return null;
  const found = new Set([...text.matchAll(LABEL_RE)].map((m) => normaliseLabel(m[1]!)));
  return found.size === 1 ? [...found][0]! : null;
}

const isTableLine = (l: string) => /^\s*\|/.test(l);

/**
 * Overall confidence ONLY when explicitly stated:
 *   1. the first non-table line of a "Confidence…" section holds exactly one label, or
 *   2. a non-table line reads "Confidence: <label>" / "Overall confidence: <label>".
 * Confidence values inside hypothesis tables are per-hypothesis and are NOT
 * promoted to an overall value.
 */
const isListLine = (l: string) => /^\s*(?:[-*+•]|\d+[.)])\s+/.test(l) || /^\s{2,}\S/.test(l);

function extractOverallConfidence(sectionBody: string | null, full: string, severalHypotheses: boolean): ConfidenceLevel | null {
  if (sectionBody) {
    const nonTable = sectionBody.split("\n").filter((l) => l.trim() && !isTableLine(l));
    const first = nonTable[0];
    if (first && !isListLine(first)) {
      const v = singleLabel(first);
      if (v) return v;
    } else if (first) {
      // Section starts with a list (often one line per hypothesis): only an
      // overall value if every label in the section is the same.
      const v = singleLabel(nonTable.join("\n"));
      if (v) return v;
      return null;
    }
  }
  const explicit = /(?:^|[\s*_(])(?:overall\s+)?confidence(?:\s+level)?[\s*_]*[:：][\s*_]*(High|Medium|Low)\b/i;
  for (const line of full.split("\n")) {
    if (isTableLine(line)) continue;
    // With several hypotheses, per-hypothesis bullets ("- Confidence: Low") are not an overall value.
    if (severalHypotheses && isListLine(line)) continue;
    const m = explicit.exec(line);
    if (m?.[1]) return normaliseLabel(m[1]);
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Tables                                                              */
/* ------------------------------------------------------------------ */

export interface MdTable {
  headers: string[];
  rows: string[][];
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim());
}

/** Cell → readable markdown: <br> becomes a newline, "•" bullets become list items. */
export function cleanCell(cell: string): string {
  return cell
    .replace(/<br\s*\/?>/gi, "\n")
    .split("\n")
    .map((l) => l.trim().replace(/^[•·▪]\s*/, "- "))
    .join("\n")
    .trim();
}

/** All GFM tables in a block of markdown. */
export function parseTables(body: string): MdTable[] {
  const out: MdTable[] = [];
  const lines = body.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (!isTableLine(lines[i]!) || !lines[i + 1] || !isTableLine(lines[i + 1]!)) continue;
    const sep = splitRow(lines[i + 1]!);
    if (!sep.every((c) => /^:?-{2,}:?$/.test(c))) continue;
    const headers = splitRow(lines[i]!).map((h) => h.replace(/\*\*/g, "").trim());
    const rows: string[][] = [];
    let j = i + 2;
    for (; j < lines.length && isTableLine(lines[j]!); j++) rows.push(splitRow(lines[j]!).map(cleanCell));
    out.push({ headers, rows });
    i = j - 1;
  }
  return out;
}

function stripTables(body: string): string {
  return body
    .split("\n")
    .filter((l) => !isTableLine(l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function col(headers: string[], re: RegExp): number {
  return headers.findIndex((h) => re.test(h));
}

const stripBold = (s: string) => s.replace(/\*\*/g, "").trim();

export function normaliseIncidentId(s: string): string {
  return stripBold(s).replace(/[‐-―−]/g, "-").replace(/\s+/g, "");
}

/* ------------------------------------------------------------------ */
/* Hypotheses                                                          */
/* ------------------------------------------------------------------ */

function splitLabel(raw: string): { label: string | null; title: string } {
  const t = stripBold(raw);
  const m = /^(?:hypothesis\s+)?([A-Z]|\d{1,2})\s*[.):–—-]\s+(.+)$/s.exec(t);
  return m ? { label: m[1]!, title: m[2]!.trim() } : { label: null, title: t };
}

function parseHypotheses(body: string): { hypotheses: Hypothesis[]; notes: string; mostLikely: string | null } {
  const ml = /most\s+likely(?:\s+hypothesis)?[\s*_]*[:：][\s*_]*(?:hypothesis\s+)?([A-Z]|\d{1,2})\b/i.exec(body);
  const mostLikely = ml?.[1] ?? null;

  // 1. Hypothesis table
  for (const t of parseTables(body)) {
    const h = t.headers;
    let titleCol = col(h, /hypothes|cause|candidate|theory|explanation/i);
    const supCol = col(h, /support|evidence\s+for|\bfor\b|\bpro/i);
    const refCol = col(h, /refut|against|missing|contradict|gap|\bcon/i);
    const confCol = col(h, /confidence|likelihood/i);
    if (titleCol < 0 && supCol < 0 && refCol < 0 && confCol < 0) continue;
    if (titleCol < 0) titleCol = 0;
    const used = new Set([titleCol, supCol, refCol, confCol]);
    const hypotheses = t.rows
      .filter((r) => (r[titleCol] ?? "").trim())
      .map<Hypothesis>((r) => {
        const { label, title } = splitLabel(r[titleCol] ?? "");
        const confCell = confCol >= 0 ? (r[confCol] ?? "") : "";
        const confidence = singleLabel(confCell);
        return {
          label,
          title,
          body: null,
          supporting: supCol >= 0 ? r[supCol] || null : null,
          refuting: refCol >= 0 ? r[refCol] || null : null,
          confidence,
          confidenceRaw: confCell && stripBold(confCell) !== confidence ? confCell : null,
          extra: h
            .map((name, i) => ({ name, value: r[i] ?? "" }))
            .filter((c, i) => !used.has(i) && c.value),
        };
      });
    if (hypotheses.length) return { hypotheses, notes: stripTables(body), mostLikely };
  }

  // 2. List of hypotheses (only when there are several top-level items)
  const items = listItems(body);
  if (items.length > 1) {
    return {
      hypotheses: items.map((it) => {
        const [first = "", ...rest] = it.split("\n");
        const { label, title } = splitLabel(first);
        const explicit = /confidence[\s*_]*[:：][\s*_]*(High|Medium|Low)\b/i.exec(it);
        return {
          label,
          title,
          body: rest.join("\n").trim() || null,
          supporting: null,
          refuting: null,
          confidence: explicit?.[1] ? normaliseLabel(explicit[1]) : null,
          confidenceRaw: null,
          extra: [],
        };
      }),
      notes: "",
      mostLikely,
    };
  }

  // 3. Prose: one hypothesis card containing the model's text as written
  return {
    hypotheses: body.trim()
      ? [{ label: null, title: "", body: body.trim(), supporting: null, refuting: null, confidence: null, confidenceRaw: null, extra: [] }]
      : [],
    notes: "",
    mostLikely,
  };
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

/** Split a model-written item into a scannable headline + secondary detail. */
export function splitItem(item: string): { head: string; detail: string } {
  const parts = item.split(/\n\s*\n/);
  if (parts.length > 1) return { head: parts[0]!.trim(), detail: parts.slice(1).join("\n\n").trim() };
  const bold = /^(\*\*[^*]+\*\*)\s*[–—:-]?\s*(.+)$/s.exec(item);
  if (bold?.[1] && bold[2] && bold[2].length > 30) return { head: bold[1], detail: bold[2] };
  const lines = item.split("\n");
  if (lines.length > 1) return { head: lines[0]!, detail: lines.slice(1).join("\n").trim() };
  return { head: item, detail: "" };
}

function parseActions(body: string): RankedAction[] {
  for (const t of parseTables(body)) {
    const h = t.headers;
    const pCol = col(h, /^(#|no\.?|rank|priority|step|order)$/i);
    let aCol = col(h, /action|step|task|recommend|what/i);
    if (aCol === pCol) aCol = -1;
    const rCol = col(h, /rationale|why|reason|purpose|justification/i);
    const firstNumeric = t.rows.every((r) => /^\**\s*\d+\s*\**$/.test(r[0] ?? ""));
    const prio = pCol >= 0 ? pCol : firstNumeric ? 0 : -1;
    if (prio < 0) continue;
    if (aCol < 0) aCol = prio === 0 ? 1 : 0;
    const used = new Set([prio, aCol, rCol]);
    // Rows are kept in the order the model wrote them: that order IS the ranking.
    return t.rows.map((r, i) => ({
      priority: stripBold(r[prio] ?? "") || String(i + 1),
      action: r[aCol] ?? "",
      rationale: rCol >= 0 ? r[rCol] || null : null,
      extra: h.map((name, k) => ({ name, value: r[k] ?? "" })).filter((c, k) => !used.has(k) && c.value),
    }));
  }
  return listItems(body).map((it, i) => {
    const { head, detail } = splitItem(it);
    return { priority: String(i + 1), action: head, rationale: detail || null, extra: [] };
  });
}

/* ------------------------------------------------------------------ */
/* Failed fixes                                                        */
/* ------------------------------------------------------------------ */

function parseFailedFixes(body: string): FailedFixItem[] {
  for (const t of parseTables(body)) {
    const h = t.headers;
    let fCol = col(h, /fix|attempt|action|change|remediation|mitigation/i);
    const iCol = col(h, /incident|source|\bid\b/i);
    const oCol = col(h, /outcome|result|effect|status|why/i);
    if (fCol < 0) fCol = 0;
    return t.rows
      .filter((r) => r[fCol])
      .map((r) => ({
        fix: r[fCol]!,
        incident: iCol >= 0 && r[iCol] ? normaliseIncidentId(r[iCol]!) : findIncidentId(r.join(" ")),
        outcome: oCol >= 0 ? r[oCol] || null : null,
      }));
  }
  return listItems(body).map((it) => ({ fix: it, incident: findIncidentId(it), outcome: null }));
}

/** First INC-style id mentioned in text (model text uses non-breaking hyphens). */
export function findIncidentId(text: string): string | null {
  const m = /\b([A-Z]{2,6})[‐-―−-](\d{2,})\b/.exec(text);
  return m ? `${m[1]}-${m[2]}` : null;
}

/* ------------------------------------------------------------------ */
/* Lists                                                               */
/* ------------------------------------------------------------------ */

/** List items, or for a table: one item per row ("**first column** — rest"). */
export function listOrTableItems(body: string): string[] {
  const t = parseTables(body)[0];
  if (t) {
    return t.rows.map((r) => {
      const [first = "", ...rest] = r;
      const tail = rest.filter(Boolean).join(" — ");
      return tail ? `**${stripBold(first)}** — ${tail}` : first;
    });
  }
  return listItems(body);
}

/**
 * Extract top-level list items (numbered or bulleted) with their indented
 * continuation lines. Returns [] when the section is prose or a table.
 */
export function listItems(body: string): string[] {
  if (/^\s*\|.*\|\s*$/m.test(body)) return [];
  const items: string[] = [];
  let cur: string[] | null = null;
  let indent = -1;
  for (const line of body.split("\n")) {
    const m = /^(\s*)(?:\d+[.)]|[-*+])\s+(.*)$/.exec(line);
    const lead = m?.[1]?.length ?? 0;
    if (m && (indent < 0 || lead <= indent)) {
      if (cur) items.push(cur.join("\n").trim());
      indent = lead;
      cur = [m[2] ?? ""];
    } else if (cur) {
      cur.push(line.replace(/^\s{1,4}/, ""));
    } else if (line.trim()) {
      return []; // prose before any list item: treat as prose
    }
  }
  if (cur) items.push(cur.join("\n").trim());
  return items.filter(Boolean);
}

export const SECTION_LABELS: Record<SectionKey, string> = {
  summary: "Incident summary",
  evidence: "Relevant historical evidence",
  rootCause: "Probable root cause",
  confidence: "Confidence",
  actions: "Recommended actions",
  missing: "Missing information",
  verification: "Verification status",
  failedFixes: "Previously failed fixes",
  other: "Additional notes",
};
