import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Renders model-generated markdown safely: react-markdown does not render raw
 * HTML by default, and links open in a new tab without referrer.
 */
export function Markdown({ children, compact }: { children: string; compact?: boolean }) {
  return (
    <div className={`md${compact ? " md--compact" : ""}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer noopener" />,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
