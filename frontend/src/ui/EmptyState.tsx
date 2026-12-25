import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  body: string;
  action?: ReactNode;
  secondary?: ReactNode;
  quiet?: ReactNode;
}

export function EmptyState({ title, body, action, secondary, quiet }: EmptyStateProps) {
  return (
    <section className="empty-state">
      <h1>{title}</h1>
      <p className="muted">{body}</p>
      {action}
      {secondary}
      {quiet}
    </section>
  );
}
