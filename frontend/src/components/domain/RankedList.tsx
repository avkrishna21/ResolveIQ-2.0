import { splitItem } from "../../lib/report";
import { Markdown } from "../ui/Markdown";

export { splitItem };

interface RankedListProps {
  items: string[];
  tone?: "blue" | "violet";
  /** Render item #1 as a featured "start here" block. */
  featureFirst?: boolean;
}

/** Numbered list that preserves the model's ordering (rank 1 = first item it gave). */
export function RankedList({ items, tone = "blue", featureFirst }: RankedListProps) {
  const [first, ...rest] = items;
  const featured = featureFirst && first != null;
  const list = featured ? rest : items;
  const offset = featured ? 1 : 0;
  return (
    <div className="stack stack--sm">
      {featured && first != null && (
        <div className="action-feature">
          <span className="action-feature__num" aria-label="Rank 1">
            1
          </span>
          <div style={{ minWidth: 0 }}>
            <div className="action-feature__kicker">Highest priority</div>
            <Item item={first} />
          </div>
        </div>
      )}
      {list.length > 0 && (
        <ol className={`ranked${tone === "violet" ? " ranked--violet" : ""}${featured ? " ranked--after-feature" : ""}`} start={offset + 1}>
          {list.map((item, i) => (
            <li key={i} className="ranked__item">
              <span className="ranked__num" aria-label={`Rank ${i + 1 + offset}`}>
                {i + 1 + offset}
              </span>
              <Item item={item} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Item({ item }: { item: string }) {
  const { head, detail } = splitItem(item);
  return (
    <div style={{ minWidth: 0 }}>
      <div className="ranked__head">
        <Markdown compact>{head}</Markdown>
      </div>
      {detail && (
        <div className="ranked__detail">
          <Markdown compact>{detail}</Markdown>
        </div>
      )}
    </div>
  );
}
