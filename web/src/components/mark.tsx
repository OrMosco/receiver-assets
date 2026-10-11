export function Mark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect x="2.5" y="2.5" width="27" height="27" rx="3" fill="#1e4a43" />
      <path
        d="M8 23.5V13.2L16 8.5l8 4.7v10.3"
        fill="none"
        stroke="#f4f0e6"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M13 23.5v-6.2h6v6.2" fill="none" stroke="#e2c48a" strokeWidth="1.6" />
    </svg>
  );
}
