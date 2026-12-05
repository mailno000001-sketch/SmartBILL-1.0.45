'use client';

interface ComingSoonTabProps {
  iconBoxGradient: string; 
  iconBoxRing: string;     
  iconName: string;        
  iconColor: string;       
  title: string;
  description: string;
  footnote: string;
}

export default function ComingSoonTab(props: ComingSoonTabProps) {
  const { iconBoxGradient, iconBoxRing, iconName, iconColor, title, description, footnote } = props;
  return (
    <div className="bg-card p-8 md:p-12 rounded-2xl border border-border shadow-sm text-center">
      <div className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${iconBoxGradient} flex items-center justify-center mx-auto mb-5 ring-1 ${iconBoxRing}`}><i className={`fa-solid fa-${iconName} ${iconColor} text-xl`} aria-hidden="true"></i></div>
      <h3 className="text-lg font-bold text-foreground mb-2">{title}</h3>
      <p className="text-sm text-muted-foreground font-medium max-w-xl mx-auto mb-3">{description}</p>
      <div className="inline-flex items-center gap-2 bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] rounded-lg px-3 py-1.5 text-xs font-semibold text-[var(--sb-warning-ink)] mb-4"><i className="fa-solid fa-clock text-[var(--sb-warning-ink)]" aria-hidden="true"></i> Coming soon</div>
      <p className="text-xs text-muted-foreground font-medium max-w-md mx-auto">{footnote}</p>
    </div>
  );
}
