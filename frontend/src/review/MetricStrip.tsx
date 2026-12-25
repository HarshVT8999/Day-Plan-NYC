interface Metric {
  label: string;
  value: string;
  detail?: string;
}

interface MetricStripProps {
  metrics: Metric[];
}

export function MetricStrip({ metrics }: MetricStripProps) {
  return (
    <div className="metric-strip">
      {metrics.map((metric) => (
        <article key={metric.label} className="metric-card">
          <p className="metric-label">{metric.label}</p>
          <p className="metric-value">{metric.value}</p>
          {metric.detail ? <p className="metric-detail">{metric.detail}</p> : null}
        </article>
      ))}
    </div>
  );
}
