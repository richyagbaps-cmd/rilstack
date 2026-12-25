import { STAMP_INK, STAMP_RINGS, stampLetters, stampMiddle } from "../../lib/stamp.ts";

/** The round company stamp, as drawn on printed invoices and waybills. */
export function Stamp({ date, size = 128, className = "" }: { date: string; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 200 200" width={size} height={size} role="img" aria-label={`Company stamp, approved ${date}`} className={className}>
      <g fill="none" stroke={STAMP_INK}>
        {STAMP_RINGS.map((c) => <circle key={c.r} cx="100" cy="100" r={c.r} strokeWidth={c.width} />)}
      </g>
      <g fill={STAMP_INK} fontWeight={700} textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif">
        {stampLetters().map((l, i) => (
          <text key={i} x={l.x} y={l.y} fontSize={l.size} transform={`rotate(${l.angle} 100 100)`}>{l.ch}</text>
        ))}
        {stampMiddle(date).map((l) => <text key={l.text} x="100" y={l.y} fontSize={l.size} letterSpacing="1">{l.text}</text>)}
      </g>
    </svg>
  );
}
