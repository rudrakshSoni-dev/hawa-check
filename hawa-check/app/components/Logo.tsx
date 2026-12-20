/** The Hawa Check mark: two gusts of air and a tick. Same drawing as app/icon.svg. */
export function LogoMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="9" fill="var(--brand)" />
      <path d="M5.5 11.5h11a3 3 0 1 0-3-3" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <path d="M5.5 17.5h6.5" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <path d="M14.5 19.5l3.5 3.5 8-9" stroke="var(--sun)" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** "Hawa Check" set as a wordmark, with the mark in front. */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-[0.22em] ${className}`}>
      <LogoMark className="h-[0.82em] w-[0.82em] shrink-0" />
      <span>
        Hawa<span className="text-brand">Check</span>
      </span>
    </span>
  );
}
