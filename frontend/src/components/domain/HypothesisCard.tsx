import { CircleHelp, FlaskConical, Star, ThumbsUp } from "lucide-react";
import type { Hypothesis } from "../../lib/report";
import type { HypothesisResponse } from "../../api/types";
import { Badge } from "../ui/Badge";
import { Markdown } from "../ui/Markdown";
import { ConfidenceChip } from "./ConfidenceChip";

/** Unified hypothesis type supporting both legacy and structured formats */
export type UnifiedHypothesis = Hypothesis | HypothesisResponse;

function getSupporting(h: UnifiedHypothesis): string | null {
  return ("supporting" in h ? h.supporting : h.supporting_evidence) ?? null;
}

function getRefuting(h: UnifiedHypothesis): string | null {
  return ("refuting" in h ? h.refuting : h.refuting_evidence) ?? null;
}

function getConfidenceRaw(h: UnifiedHypothesis): string | null {
  return ("confidenceRaw" in h ? h.confidenceRaw : h.confidence_raw) ?? null;
}

function getExtra(h: UnifiedHypothesis): { name: string; value: string }[] {
  if ("extra" in h) {
    return h.extra;
  }
  return Object.entries(h.extra_fields ?? {}).map(([name, value]) => ({ name, value }));
}

interface HypothesisCardProps {
  h: UnifiedHypothesis;
  index: number;
  total: number;
  mostLikely: boolean;
}

/**
 * One model-written root-cause hypothesis. Everything inside is AI output:
 * "supporting" and "refuting / missing" are the model's own summaries, not
 * stored records (those live in the Recalled evidence section).
 */
export function HypothesisCard({ h, index, total, mostLikely }: HypothesisCardProps) {
  const label = h.label ?? (total > 1 ? String(index + 1) : null);
  const supporting = getSupporting(h);
  const refuting = getRefuting(h);
  const confidenceRaw = getConfidenceRaw(h);
  const extra = getExtra(h);

  return (
    <article className={`hyp${mostLikely ? " hyp--top" : ""}`}>
      <header className="hyp__head">
        <div className="hyp__titlewrap">
          {label ? (
            <span className="hyp__label" aria-label={`Hypothesis ${label}`}>
              {label}
            </span>
          ) : (
            <span className="hyp__label hyp__label--icon" aria-hidden>
              <FlaskConical />
            </span>
          )}
          <div style={{ minWidth: 0 }}>
            {h.title && (
              <h3 className="hyp__title">
                <Markdown compact>{h.title}</Markdown>
              </h3>
            )}
            {mostLikely && (
              <Badge tone="violet" icon={<Star aria-hidden />} title="The model explicitly named this hypothesis as most likely">
                Model's most likely
              </Badge>
            )}
          </div>
        </div>
        <div className="hyp__conf">
          <span className="hyp__conf-label">Confidence</span>
          {h.confidence ? (
            <ConfidenceChip level={h.confidence} />
          ) : confidenceRaw ? (
            <span className="small muted" title="The model's wording was not a single Low / Medium / High label">
              {confidenceRaw}
            </span>
          ) : (
            <span className="conf-chip is-none">Not stated</span>
          )}
        </div>
      </header>

      {h.body && (
        <div className="hyp__body">
          <Markdown>{h.body}</Markdown>
        </div>
      )}

      {(supporting || refuting) && (
        <div className="hyp__grid">
          <section className="hyp__col hyp__col--for">
            <h4>
              <ThumbsUp aria-hidden /> Supporting evidence <span className="faint">(as cited by model)</span>
            </h4>
            {supporting ? <Markdown compact>{supporting}</Markdown> : <p className="small faint">None stated.</p>}
          </section>
          <section className="hyp__col hyp__col--against">
            <h4>
              <CircleHelp aria-hidden /> Refuting or missing evidence
            </h4>
            {refuting ? <Markdown compact>{refuting}</Markdown> : <p className="small faint">None stated.</p>}
          </section>
        </div>
      )}

      {extra.length > 0 && (
        <dl className="kv hyp__extra">
          {extra.map((e) => (
            <div key={e.name} style={{ display: "contents" }}>
              <dt>{e.name}</dt>
              <dd>
                <Markdown compact>{e.value}</Markdown>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </article>
  );
}