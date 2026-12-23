/** A calm "nothing here yet" panel, used wherever a list is empty. */
export function Empty({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex items-center gap-4 rounded-2xl border border-dashed border-line px-5 py-5 text-ink/70 ${className}`}>
      <span aria-hidden className="icon-tile grid h-10 w-10 shrink-0 place-items-center rounded-xl">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 13h5l1.5 3h5L16 13h5" />
          <path d="M5.5 5h13L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z" />
        </svg>
      </span>
      <p>{children}</p>
    </div>
  );
}
