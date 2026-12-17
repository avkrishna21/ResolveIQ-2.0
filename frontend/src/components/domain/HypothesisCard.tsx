import { CircleHelp, FlaskConical, Star, ThumbsUp } from "lucide-react";
import type { Hypothesis } from "../../lib/report";
import { Badge } from "../ui/Badge";
import { Markdown } from "../ui/Markdown";
import { ConfidenceChip } from "./ConfidenceChip";

interface HypothesisCardProps {
  h: Hypothesis;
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
          ) : h.confidenceRaw ? (
            <span className="small muted" title="The model's wording was not a single Low / Medium / High label">
              {h.confidenceRaw}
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

      {(h.supporting || h.refuting) && (
        <div className="hyp__grid">
          <section className="hyp__col hyp__col--for">
            <h4>
              <ThumbsUp aria-hidden /> Supporting evidence <span className="faint">(as cited by model)</span>
            </h4>
            {h.supporting ? <Markdown compact>{h.supporting}</Markdown> : <p className="small faint">None stated.</p>}
          </section>
          <section className="hyp__col hyp__col--against">
            <h4>
              <CircleHelp aria-hidden /> Refuting or missing evidence
            </h4>
            {h.refuting ? <Markdown compact>{h.refuting}</Markdown> : <p className="small faint">None stated.</p>}
          </section>
        </div>
      )}

      {h.extra.length > 0 && (
        <dl className="kv hyp__extra">
          {h.extra.map((e) => (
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
