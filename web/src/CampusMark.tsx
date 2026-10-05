export function CampusMark({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 80 80"
      fill="none"
      aria-hidden="true"
    >
      <path d="M12 29 40 13l28 16H12Z" fill="currentColor" />
      <path
        d="M16 34h48M13 65h54M10 71h60"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M22 39v19M34 39v19M46 39v19M58 39v19"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <circle cx="40" cy="24" r="3" fill="var(--mark-cutout, var(--surface))" />
    </svg>
  );
}
