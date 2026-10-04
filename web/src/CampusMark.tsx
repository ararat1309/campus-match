export function CampusMark({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M60 9v16M55 25h10l5 12H50l5-12Z"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M48 39h24v62H48zM23 63h25v38H23zM72 63h25v38H72z"
        fill="currentColor"
      />
      <path
        d="M18 61h30M72 61h30M16 103h88M12 110h96"
        stroke="currentColor"
        strokeWidth="3"
      />
      <path
        d="M54 48h4v7h-4zM62 48h4v7h-4zM54 62h4v7h-4zM62 62h4v7h-4zM30 71h5v8h-5zM39 71h5v8h-5zM77 71h5v8h-5zM86 71h5v8h-5zM30 86h5v8h-5zM39 86h5v8h-5zM77 86h5v8h-5zM86 86h5v8h-5zM55 101V86a5 5 0 0 1 10 0v15"
        fill="var(--paper, #f7f5ef)"
      />
      <circle cx="60" cy="17" r="3" fill="currentColor" />
    </svg>
  );
}
