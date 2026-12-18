import { CalendarClock, FileText, Fingerprint, MapPin, Server, TriangleAlert } from "lucide-react";
import type { EvidenceRecord } from "../../api/types";
import { formatDateTime } from "../../lib/format";
import {
  environmentConfirmed,
  isEnvironmentField,
  mentionedIncidentIds,
  mentionsFailedFix,
  parseFactText,
  sourceIncidentId,
} from "../../lib/memory";
import { Badge } from "../ui/Badge";
import { EnvText, hasEnvLabel } from "./EnvText";
import { SeverityBadge, StatusBadge } from "./SeverityBadge";

const TYPE_LABELS: Record<string, string> = {
  world: "World fact",
  experience: "Experience",
  observation: "Observation",
  opinion: "Opinion",
};

interface EvidenceCardProps {
  record: EvidenceRecord;
  /** Position in Hindsight's recall order (0-based). */
  index?: number;
  /** Hide incident-level metadata when the card sits inside an incident group. */
  inGroup?: boolean;
}

/**
 * One record exactly as returned by Hindsight recall. The statement and every
 * appended field are shown verbatim; environment labels are flagged unverified.
 */
export function EvidenceCard({ record, index, inGroup }: EvidenceCardProps) {
  const { core, fields } = parseFactText(record.text);
  const meta = record.metadata ?? {};
  const source = sourceIncidentId(record);
  const mentioned = source ? [] : mentionedIncidentIds(record.text);
  const failedFix = mentionsFailedFix(record.text);
  const tags = (record.tags ?? []).filter((t) => !t.startsWith("service:") && !t.startsWith("severity:"));
  const envInText = hasEnvLabel(core);

  return (
    <article className={`evidence${failedFix ? " evidence--failed-fix" : ""}`}>
      <div className="evidence__top">
        <div className="row">
          {index != null && <span className="evidence__num mono">#{index + 1}</span>}
          {record.type && (
            <Badge square tone="blue">
              {TYPE_LABELS[record.type] ?? record.type}
            </Badge>
          )}
          {failedFix && (
            <Badge square tone="red" title="Keyword match on the stored text">
              Mentions failed fix
            </Badge>
          )}
        </div>
        {!inGroup && (
          <div className="row">
            <SeverityBadge severity={meta.severity} />
            <StatusBadge status={meta.status} />
          </div>
        )}
      </div>

      <p className="evidence__text">
        <EnvText text={core} />
      </p>

      {fields.length > 0 && (
        <dl className="evidence__fields">
          {fields.map((f, i) => {
            const env = isEnvironmentField(f.name);
            const confirmed = env && environmentConfirmed(record, f.value);
            return (
              <div key={i} className={`evidence__field${env && !confirmed ? " is-env" : ""}`}>
                <dt>
                  {env ? <MapPin aria-hidden /> : f.name.toLowerCase() === "when" ? <CalendarClock aria-hidden /> : null}
                  {f.name}
                </dt>
                <dd>
                  {f.value}
                  {env && !confirmed && (
                    <span className="env-note" title="Hindsight-generated environment label. The original incident data does not confirm it.">
                      <TriangleAlert aria-hidden /> unverified
                    </span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {envInText && fields.every((f) => !isEnvironmentField(f.name)) && (
        <p className="env-caption">
          <TriangleAlert aria-hidden /> Environment wording in this memory is Hindsight-generated and unverified.
        </p>
      )}

      <div className="evidence__meta">
        {source ? (
          <span title="Source incident (from record metadata / document id)">
            <FileText aria-hidden />
            Source <span className="mono evidence__id">{source}</span>
          </span>
        ) : (
          <span title="This record has no source document id in Hindsight">
            <FileText aria-hidden />
            No source document
            {mentioned.length > 0 && (
              <>
                {" "}
                · mentions <span className="mono evidence__id">{mentioned.join(", ")}</span> in text
              </>
            )}
          </span>
        )}
        {!inGroup && meta.service && (
          <span>
            <Server aria-hidden />
            {meta.service}
          </span>
        )}
        {record.occurred_start && (
          <span title="occurred_start reported by Hindsight">
            <CalendarClock aria-hidden />
            {formatDateTime(record.occurred_start)}
          </span>
        )}
        <span title={`Hindsight memory id: ${record.id}`}>
          <Fingerprint aria-hidden />
          <span className="mono">{record.id.slice(0, 8)}</span>
        </span>
      </div>

      {tags.length > 0 && (
        <div className="evidence__tags">
          {tags.map((t) => (
            <span key={t} className="tag">
              {t}
            </span>
          ))}
        </div>
      )}
    </article>
  );
}
