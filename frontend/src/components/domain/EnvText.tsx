import type { ReactNode } from "react";
import { envRegex } from "../../lib/memory";

const TITLE =
  "Environment label from Hindsight-generated memory. Unverified: the original incident data does not confirm the environment.";

/**
 * Renders stored text verbatim, wrapping environment words ("production",
 * "staging", …) in an "unverified" marker. The text itself is never changed.
 */
export function EnvText({ text, confirmed = false }: { text: string; confirmed?: boolean }) {
  if (confirmed) return <>{text}</>;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(envRegex())) {
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    out.push(
      <mark key={i} className="env-flag" title={TITLE}>
        {m[0]}
        <span className="sr-only"> (environment unverified)</span>
      </mark>,
    );
    last = i + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

export function hasEnvLabel(text: string): boolean {
  return envRegex().test(text);
}
