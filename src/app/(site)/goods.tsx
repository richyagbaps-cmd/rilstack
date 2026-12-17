import type { ReactNode } from "react";

// Flat drawings of what the company trades, in the colours of the site.
const INK = "#14263d";
const MAIZE = "#f5b81c";
const LEAF = "#2e6b45";
const CLAY = "#c24a28";
const CREAM = "#fff3cf";

const Art = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 240 170" className="h-auto w-full" aria-hidden="true">
    {children}
  </svg>
);

const GRAINS = [
  [92, 44], [108, 36], [124, 33], [140, 38], [154, 46], [100, 54], [117, 48], [133, 50], [146, 57], [84, 56], [162, 57],
];

const Sack = () => (
  <Art>
    <ellipse cx="124" cy="158" rx="84" ry="7" fill={INK} opacity=".25" />
    <path d="M70 64 Q124 2 178 64 Z" fill={MAIZE} />
    {GRAINS.map(([x, y], i) => (
      <ellipse key={i} cx={x} cy={y} rx="5.5" ry="3.2" fill={CREAM} transform={`rotate(${(i * 47) % 180} ${x} ${y})`} />
    ))}
    <path d="M64 70 Q54 120 66 156 Q124 166 182 156 Q194 120 184 70 Q124 86 64 70Z" fill={CREAM} />
    <path d="M58 60 Q124 80 190 60 Q196 72 188 80 Q124 98 60 80 Q52 72 58 60Z" fill="#e9d59b" />
    <path d="M62 72 Q124 91 186 72" fill="none" stroke={INK} strokeWidth="2.5" strokeDasharray="7 5" />
    <path d="M124 146 V108 M124 120 q-16 -2 -18 -15 q15 1 18 15 M124 120 q16 -2 18 -15 q-15 1 -18 15 M124 137 q-16 -2 -18 -15 q15 1 18 15 M124 137 q16 -2 18 -15 q-15 1 -18 15" fill={LEAF} stroke={LEAF} strokeWidth="2.5" strokeLinejoin="round" />
  </Art>
);

const Packets = () => (
  <Art>
    <ellipse cx="122" cy="158" rx="98" ry="7" fill="#000" opacity=".3" />
    <path d="M30 60 H108 V157 H30Z" fill={MAIZE} />
    <path d="M30 60 L44 44 H122 L108 60Z" fill={CREAM} />
    <path d="M108 60 L122 44 V142 L108 157Z" fill="#c98f0c" />
    <path d="M44 80 H94 V118 H44Z" fill={INK} />
    <path d="M69 88 q15 11 0 24 q-15 -13 0 -24Z" fill={MAIZE} />
    <path d="M48 132 H90 M48 142 H76" stroke={INK} strokeWidth="4" />
    <rect x="132" y="82" width="46" height="75" fill="#dfe7ea" />
    <ellipse cx="155" cy="157" rx="23" ry="5" fill="#dfe7ea" />
    <rect x="132" y="96" width="46" height="44" fill={CLAY} />
    <circle cx="155" cy="118" r="12" fill={CREAM} />
    <ellipse cx="155" cy="82" rx="23" ry="6" fill="#f6f9fa" stroke="#aebdc4" strokeWidth="2" />
    <path d="M186 40 H226 L222 50 V147 L226 157 H186 L190 147 V50Z" fill="#8fc3a1" />
    <path d="M186 40 H226 L223 48 H189Z M189 149 H223 L226 157 H186Z" fill={LEAF} />
    <ellipse cx="206" cy="98" rx="12" ry="20" fill={CREAM} />
  </Art>
);

const Capsule = ({ x, y, turn }: { x: number; y: number; turn: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <path d="M0 -9 H-13 a9 9 0 0 0 0 18 H0Z" fill={INK} />
    <path d="M0 -9 H13 a9 9 0 0 1 0 18 H0Z" fill={CREAM} />
  </g>
);

const Bottle = () => (
  <Art>
    <ellipse cx="122" cy="158" rx="90" ry="7" fill={INK} opacity=".25" />
    <rect x="66" y="22" width="60" height="26" rx="4" fill={INK} />
    <path d="M74 26 V44 M84 26 V44 M94 26 V44 M104 26 V44 M114 26 V44" stroke="#3b506b" strokeWidth="2.5" />
    <path d="M70 48 H122 V56 Q140 60 140 76 V146 Q140 157 129 157 H63 Q52 157 52 146 V76 Q52 60 70 56Z" fill={MAIZE} />
    <rect x="52" y="84" width="88" height="50" fill={CREAM} />
    <path d="M96 127 C80 118 80 102 96 91 C112 102 112 118 96 127Z" fill={LEAF} />
    <path d="M96 127 V100" stroke={CREAM} strokeWidth="2.5" />
    <Capsule x={172} y={147} turn={-8} />
    <Capsule x={206} y={142} turn={28} />
    <Capsule x={186} y={124} turn={-32} />
  </Art>
);

const COB = Array.from({ length: 9 }, (_, row) => Array.from({ length: 4 }, (_, col) => [row, col])).flat();

const Maize = () => (
  <Art>
    <ellipse cx="122" cy="158" rx="84" ry="7" fill={INK} opacity=".2" />
    <clipPath id="cob">
      <path d="M120 8 C146 34 150 92 138 146 H102 C90 92 94 34 120 8Z" />
    </clipPath>
    <g clipPath="url(#cob)">
      <rect x="84" y="4" width="72" height="150" fill="#d8980b" />
      {COB.map(([row, col]) => (
        <rect key={`${row}-${col}`} x={88 + col * 16} y={6 + row * 16 + (col % 2) * 5} width="14.5" height="14.5" rx="5" fill={MAIZE} />
      ))}
    </g>
    <path d="M120 157 C70 156 52 110 60 56 C92 78 112 112 120 157Z" fill={LEAF} />
    <path d="M120 157 C170 156 188 110 180 56 C148 78 128 112 120 157Z" fill="#3d8457" />
    <path d="M120 157 C96 132 86 104 88 80 M120 157 C144 132 154 104 152 80" fill="none" stroke={CREAM} strokeWidth="2" opacity=".6" />
    <circle cx="200" cy="140" r="17" fill={CLAY} />
    <path d="M200 124 q2 -9 11 -10" stroke={LEAF} strokeWidth="4" fill="none" />
    <path d="M22 157 C14 138 30 122 46 130 C60 137 60 157 46 157Z" fill="#8a5a34" />
    <path d="M30 144 h7 M40 138 h7 M38 150 h7" stroke={CREAM} strokeWidth="2" opacity=".7" />
  </Art>
);

const Field = () => (
  <Art>
    <circle cx="168" cy="50" r="27" fill={CLAY} />
    <path d="M0 84 Q62 58 126 80 T240 74 V100 H0Z" fill="#6ba47f" />
    <path d="M0 88 H240 V170 H0Z" fill={LEAF} />
    {[-210, -130, -66, -18, 18, 66, 130, 210].map((x) => (
      <path key={x} d={`M${120 + x * 0.16} 88 L${120 + x * 1.1} 170`} stroke="#9ccbab" strokeWidth="4" />
    ))}
    <path d="M54 88 V46 M54 66 q-15 -2 -18 -16 q16 1 18 16 M54 56 q15 -2 18 -16 q-16 1 -18 16" stroke={INK} strokeWidth="3" fill={INK} strokeLinejoin="round" />
  </Art>
);

const KINDS = [
  { words: /supplement|vitamin|health/i, art: Bottle, panel: "bg-clay text-white" },
  { words: /packa|packed|tin|carton|processed food/i, art: Packets, panel: "bg-ink text-white" },
  { words: /contract|field|land/i, art: Field, panel: "bg-[#d3e6ee] text-ink" },
  { words: /agric|farm|produce|maize|crop/i, art: Maize, panel: "bg-[#e3efdf] text-ink" },
  { words: /./, art: Sack, panel: "bg-leaf text-white" },
];

/** The drawing and colours that suit a service, from the words in its name. */
export const drawingFor = (title: string) => KINDS.find((k) => k.words.test(title)) ?? KINDS[4];
