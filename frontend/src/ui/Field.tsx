import type { ReactNode } from "react";

interface FieldProps {
  label: string;
  error?: string | null;
  children: ReactNode;
}

export function Field({ label, error = null, children }: FieldProps) {
  return (
    <label className="field">
      {label}
      {children}
      {error ? <span className="field-error">{error}</span> : null}
    </label>
  );
}
