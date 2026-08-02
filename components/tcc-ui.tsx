import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

type ClassNameProps = { className?: string };
export type ButtonVariant = "primary" | "secondary" | "outline" | "danger" | "danger-outline";
export type ButtonSize = "compact" | "standard" | "large";

function classes(...values: Array<string | undefined>) { return values.filter(Boolean).join(" "); }

export function TccCard({ className, ...props }: HTMLAttributes<HTMLElement> & ClassNameProps) {
  return <section className={classes("tcc-card", className)} {...props} />;
}

export function TccPageHeader({ title, description, action, className }: { title: string; description?: string; action?: ReactNode; className?: string }) {
  return <div className={classes("tcc-page-header", className)}>
    <div className="tcc-page-header-copy">
      <h2 className="tcc-page-title">{title}</h2>
      {description ? <p className="tcc-page-description">{description}</p> : null}
    </div>
    {action ? <div className="tcc-page-header-action">{action}</div> : null}
  </div>;
}

export function TccButton({ variant = "secondary", size = "standard", className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & ClassNameProps & { variant?: ButtonVariant; size?: ButtonSize }) {
  const variantClass = variant === "danger-outline" ? "tcc-btn-danger-outline" : `tcc-btn-${variant}`;
  return <button type="button" className={classes("tcc-btn", variantClass, size === "compact" ? "tcc-btn-compact" : size === "large" ? "tcc-btn-large" : undefined, "tcc-focus", className)} {...props}>{children}</button>;
}

export function TccMetricTile({ label, value, unit, detail, className }: { label: string; value: string; unit?: string; detail?: string; className?: string }) {
  return <div className={classes("tcc-metric", className)}><p className="tcc-metric-label">{label}</p><p className="tcc-metric-value">{value}{unit ? <span className="ml-1 text-xs font-medium text-white/55">{unit}</span> : null}</p><p className="tcc-metric-detail">{detail || (value === "—" ? "No record" : "")}</p></div>;
}

export function TccBadge({ tone = "neutral", children, className }: { tone?: "success" | "active" | "warning" | "attention" | "recovery" | "neutral" | "holding" | "optional" | "progress" | "latest"; children: ReactNode; className?: string }) {
  return <span className={classes("tcc-badge", `tcc-badge-${tone}`, className)}>{children}</span>;
}

export function TccNotice({ tone = "info", children, className, ...props }: HTMLAttributes<HTMLDivElement> & ClassNameProps & { tone?: "info" | "error" | "success" }) {
  return <div className={classes("tcc-notice", `tcc-notice-${tone}`, className)} {...props}>{children}</div>;
}

export function TccEmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="tcc-inset text-center"><p className="font-semibold">{title}</p><p className="mt-1 text-sm text-white/60">{description}</p>{action ? <div className="mt-3">{action}</div> : null}</div>;
}
