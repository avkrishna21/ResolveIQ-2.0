import { useId, type ReactNode } from "react";

interface FieldProps {
  label: ReactNode;
  optional?: boolean;
  hint?: ReactNode;
  error?: string | null;
  className?: string;
  /** Render-prop receives the generated id + aria props to spread on the control. */
  children: (props: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) => ReactNode;
}

export function Field({ label, optional, hint, error, className, children }: FieldProps) {
  const id = useId();
  const descId = `${id}-desc`;
  return (
    <div className={["field", className].filter(Boolean).join(" ")}>
      <label className="field__label" htmlFor={id}>
        <span>{label}</span>
        {optional && <span className="field__optional">Optional</span>}
      </label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": hint || error ? descId : undefined,
      })}
      {error ? (
        <span id={descId} className="field__error">
          {error}
        </span>
      ) : (
        hint && (
          <span id={descId} className="field__hint">
            {hint}
          </span>
        )
      )}
    </div>
  );
}
