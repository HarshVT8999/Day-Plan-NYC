interface StatusBandProps {
  tone: "ontime" | "soon" | "late";
  label: string;
  detail: string;
}

export function StatusBand({ tone, label, detail }: StatusBandProps) {
  return (
    <p className="status-band" data-tone={tone}>
      <span aria-hidden="true">{tone === "late" ? "!" : tone === "soon" ? "→" : "✓"}</span>
      <strong>{label}</strong>
      <span>{detail}</span>
    </p>
  );
}
