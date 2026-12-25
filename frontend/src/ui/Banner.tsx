interface BannerProps {
  tone?: "error" | "warn" | "info";
  message: string;
}

export function Banner({ tone = "info", message }: BannerProps) {
  const className = tone === "info" ? "banner" : `banner ${tone}`;
  return (
    <p className={className} role={tone === "error" ? "alert" : undefined}>
      {message}
    </p>
  );
}
