import type { CSSProperties, ReactNode } from "react";

// The cast: die-cut stickers of what the company trades. Each is drawn in a 160 box, around its middle,
// so the same drawing works as a falling sticker, a shop picture or a person's avatar.
const INK = "#2b0f3a";
const LEAF = "#12a150";
const DARK_LEAF = "#0a7a3b";

function Face({ x = 80, y = 88, gap = 17, light = false }: { x?: number; y?: number; gap?: number; light?: boolean }) {
  const line = light ? "#fff" : INK;
  return (
    <g>
      <g className="blink">
        {[x - gap, x + gap].map((cx) => (
          <g key={cx}>
            <circle cx={cx} cy={y} r="10" fill="#fff" />
            <circle className="pupil" cx={cx} cy={y} r="5.6" fill={INK} />
            <circle className="pupil" cx={cx + 2} cy={y - 2.4} r="1.9" fill="#fff" />
          </g>
        ))}
      </g>
      <path d={`M${x - 8} ${y + 13} q8 10 16 0`} fill="none" stroke={line} strokeWidth="4" strokeLinecap="round" />
      <circle cx={x - gap - 12} cy={y + 13} r="5" fill="#ff7ab8" opacity=".65" />
      <circle cx={x + gap + 12} cy={y + 13} r="5" fill="#ff7ab8" opacity=".65" />
    </g>
  );
}

const TOMATO = "M80 38 C112 26 148 48 148 88 C148 126 118 148 80 148 C42 148 12 126 12 88 C12 48 48 26 80 38Z";
const PEPPER = "M50 44 C66 34 94 34 110 44 C142 46 150 74 138 98 C134 124 108 148 82 148 C54 148 28 126 23 98 C10 74 20 46 50 44Z";
const ONION = "M80 10 C84 32 98 42 120 56 C158 80 146 144 80 144 C14 144 2 80 40 56 C62 42 76 32 80 10Z";
const COB = "M80 8 C110 12 122 52 118 94 C116 128 100 146 80 146 C60 146 44 128 42 94 C38 52 50 12 80 8Z";
const HUSKS = "M80 152 C34 152 14 116 20 70 C48 84 68 112 80 152Z M80 152 C126 152 146 116 140 70 C112 84 92 112 80 152Z";
const YAM = "M34 42 C62 14 112 20 134 46 C156 74 148 122 118 140 C84 158 34 146 18 112 C8 88 14 62 34 42Z";
const SACK = "M36 46 C20 84 16 120 26 144 C60 154 100 154 134 144 C144 120 140 84 124 46Z M30 34 C60 24 100 24 130 34 C138 44 136 54 126 60 C96 68 64 68 34 60 C24 54 22 44 30 34Z";
const GRAIN = "M40 40 C46 8 114 8 120 40Z";
const CAN = "M26 30 C26 12 134 12 134 30 V130 C134 148 26 148 26 130Z";
const BOTTLE = "M48 10 H112 C117 10 119 13 119 18 V38 C119 42 117 44 113 44 C130 50 136 58 136 74 V130 C136 144 130 150 116 150 H44 C30 150 24 144 24 130 V74 C24 58 30 50 47 44 C43 44 41 42 41 38 V18 C41 13 43 10 48 10Z";
const PLANTAIN = "M22 26 C34 20 42 24 44 34 C52 74 88 96 130 92 C146 92 152 104 144 114 C118 146 62 140 34 104 C16 80 14 48 22 26Z";
const NUT = "M80 8 C110 8 126 30 118 54 C114 66 114 72 122 84 C142 116 120 152 80 152 C40 152 18 116 38 84 C46 72 46 66 42 54 C34 30 50 8 80 8Z";
const RAYS = Array.from({ length: 12 }, (_, i) => `M80 80 L${(80 + 70 * Math.cos((i * Math.PI) / 6)).toFixed(1)} ${(80 + 70 * Math.sin((i * Math.PI) / 6)).toFixed(1)}`).join(" ");
const SUN = "M80 26 a54 54 0 1 0 .01 0Z";
const BOX = "M24 34 L46 12 H144 V122 L122 148 H24Z";

const FISH = "M8 84 C26 44 78 34 112 72 L148 42 C154 50 144 70 140 84 C144 98 154 118 148 126 L112 98 C78 132 26 126 8 84Z";
const FINS = "M52 50 C60 26 88 26 98 58Z M58 116 C62 136 82 138 90 112Z";

/** One fish, dressed as whichever kind is wanted. */
function fish(back: string, belly: string, fin: string, marks: ReactNode, y = 80): Drawing {
  return {
    cut: [FISH, FINS],
    art: (
      <>
        <path d={FINS} fill={fin} />
        <path d="M108 74 L148 42 C154 50 144 70 140 84 C144 98 154 118 148 126 L108 96Z" fill={fin} />
        <path d="M8 84 C26 44 78 34 116 78 L116 90 C78 132 26 126 8 84Z" fill={belly} />
        <path d="M8 84 C26 44 78 34 116 80 C84 78 50 84 8 84Z" fill={back} />
        {marks}
        <path d="M76 88 q14 6 4 18" stroke={fin} strokeWidth="5" strokeLinecap="round" fill="none" />
        <Face x={46} y={y} gap={13} />
      </>
    ),
  };
}
const STOCKFISH = "M14 60 C28 40 58 44 78 58 L128 40 L150 30 L146 62 L152 96 L126 88 L80 102 C56 118 26 118 14 98 C24 88 24 70 14 60Z";

type Drawing = { cut: string[]; art: ReactNode };
const CAST = {
  tomato: {
    cut: [TOMATO, "M80 12 L96 34 L126 30 L108 52 L80 60 L52 52 L34 30 L64 34Z"],
    art: (
      <>
        <path d={TOMATO} fill="#ff4a26" />
        <path d="M122 60 C140 84 134 122 96 142 C132 136 148 114 148 88 C148 70 138 60 122 60Z" fill="#d9300f" />
        <path d="M30 78 C32 64 40 56 50 54" stroke="#ffb09c" strokeWidth="7" strokeLinecap="round" fill="none" />
        <path d="M80 12 C84 24 88 30 96 34 C106 28 116 28 126 30 C122 42 116 48 108 50 C100 50 90 52 80 60 C70 52 60 50 52 50 C44 48 38 42 34 30 C44 28 54 28 64 34 C72 30 76 24 80 12Z" fill={LEAF} />
        <Face y={94} />
      </>
    ),
  },
  pepper: {
    cut: [PEPPER, "M72 8 H92 V48 H72Z"],
    art: (
      <>
        <path d={PEPPER} fill="#ff8a00" />
        <path d="M50 46 C40 80 48 120 66 146 M110 46 C122 80 112 120 96 147" stroke="#d96a00" strokeWidth="5" fill="none" strokeLinecap="round" />
        <path d="M32 74 C32 64 36 58 42 56" stroke="#ffd08a" strokeWidth="7" strokeLinecap="round" fill="none" />
        <path d="M46 48 C56 30 72 36 76 34 C78 24 74 16 72 10 C78 4 88 6 92 10 C90 20 88 28 88 34 C98 36 110 34 116 48 C104 56 96 48 81 56 C68 48 58 56 46 48Z" fill={DARK_LEAF} />
        <Face y={92} />
      </>
    ),
  },
  onion: {
    cut: [ONION, "M62 140 L56 154 H104 L98 140Z"],
    art: (
      <>
        <path d="M66 140 L60 153 M76 142 L74 155 M86 142 L88 155 M96 140 L101 153" stroke="#d9a5c4" strokeWidth="4" strokeLinecap="round" />
        <path d={ONION} fill="#f062a6" />
        <path d="M80 12 C70 50 36 74 44 136 M80 12 C90 50 124 74 116 136" stroke="#c43a80" strokeWidth="4" fill="none" />
        <path d="M80 12 C80 40 66 60 66 70 M80 12 C82 40 94 58 94 68" stroke="#ffb3d6" strokeWidth="3.5" fill="none" strokeLinecap="round" />
        <path d="M26 92 C28 80 34 74 40 70" stroke="#ffd3e7" strokeWidth="7" strokeLinecap="round" fill="none" />
        <Face y={98} />
      </>
    ),
  },
  corn: {
    cut: [COB, HUSKS],
    art: (
      <>
        <path d={COB} fill="#f2a900" />
        {Array.from({ length: 8 }, (_, r) =>
          [0, 1, 2, 3].map((c) => {
            const wide = [24, 48, 62, 66, 66, 64, 58, 46][r] / 4;
            return <rect key={`${r}${c}`} x={80 + (c - 2) * wide + 1} y={14 + r * 15.5} width={wide - 2} height="13.5" rx="5" fill={(r + c) % 3 ? "#ffd23e" : "#ffe27a"} />;
          }),
        )}
        <path d="M80 152 C34 152 14 116 20 70 C48 84 68 112 80 152Z" fill={LEAF} />
        <path d="M80 152 C126 152 146 116 140 70 C112 84 92 112 80 152Z" fill={DARK_LEAF} />
        <path d="M76 144 C60 122 46 106 32 94 M84 144 C100 122 114 106 128 94" stroke="#7fe0a5" strokeWidth="3" fill="none" strokeLinecap="round" />
        <Face y={66} />
      </>
    ),
  },
  yam: {
    cut: [YAM],
    art: (
      <>
        <path d={YAM} fill="#a5683a" />
        <path d="M126 60 C142 90 130 124 92 142 C116 144 144 120 144 88 C144 76 138 66 126 60Z" fill="#83502a" />
        <path d="M44 50 C54 40 66 37 76 37" stroke="#d39a6b" strokeWidth="7" strokeLinecap="round" fill="none" />
        <path d="M30 78 h9 M100 42 h10 M40 122 h10 M74 134 h9 M112 116 h9 M124 84 h8 M52 66 h7" stroke="#6b3d1d" strokeWidth="4" strokeLinecap="round" />
        <Face y={88} x={78} />
      </>
    ),
  },
  sack: {
    cut: [SACK, GRAIN],
    art: (
      <>
        <path d={GRAIN} fill="#ffc21a" />
        {[[58, 26], [72, 19], [88, 20], [101, 27], [66, 33], [81, 30], [95, 35], [52, 36], [109, 37]].map(([x, y], i) => (
          <ellipse key={i} cx={x} cy={y} rx="5.5" ry="3.2" fill="#fff6d6" transform={`rotate(${(i * 47) % 180} ${x} ${y})`} />
        ))}
        <path d="M36 46 C20 84 16 120 26 144 C60 154 100 154 134 144 C144 120 140 84 124 46Z" fill="#f4dca6" />
        <path d="M120 64 C132 92 130 124 112 149 L134 144 C144 120 140 84 126 52Z" fill="#dcbd7c" />
        <path d="M30 38 C60 50 100 50 130 38 C138 46 136 56 126 62 C96 72 64 72 34 62 C24 56 22 46 30 38Z" fill="#fff0cb" />
        <path d="M36 55 C64 64 96 64 124 55" stroke="#ff4a26" strokeWidth="4" strokeDasharray="8 6" fill="none" strokeLinecap="round" />
        <Face y={96} />
      </>
    ),
  },
  can: {
    cut: [CAN],
    art: (
      <>
        <path d="M26 30 V130 C26 148 134 148 134 130 V30Z" fill="#dbe8ee" />
        <path d="M26 50 C40 60 120 60 134 50 V116 C120 127 40 127 26 116Z" fill="#1c9ff0" />
        <path d="M114 57 C122 56 130 53 134 50 V116 C130 119 122 121 114 122Z" fill="#0f78bb" />
        <path d="M34 62 V110" stroke="#9edcff" strokeWidth="6" strokeLinecap="round" />
        <ellipse cx="80" cy="30" rx="54" ry="14" fill="#f5fafc" stroke="#a9bfc9" strokeWidth="4" />
        <ellipse cx="80" cy="30" rx="18" ry="5" fill="none" stroke="#a9bfc9" strokeWidth="4" />
        <Face y={84} light />
      </>
    ),
  },
  bottle: {
    cut: [BOTTLE],
    art: (
      <>
        <path d={BOTTLE} fill="#ffc21a" />
        <rect x="41" y="10" width="78" height="34" rx="7" fill={INK} />
        <path d="M54 17 V37 M67 17 V37 M80 17 V37 M93 17 V37 M106 17 V37" stroke="#6b3f82" strokeWidth="4" strokeLinecap="round" />
        <path d="M24 70 H136 V130 H24Z" fill="#fff" />
        <path d="M118 70 H136 V130 H118Z" fill="#eadff0" />
        <path d="M34 60 C38 54 44 52 52 51" stroke="#ffe9a8" strokeWidth="6" strokeLinecap="round" fill="none" />
        <path d="M24 130 H136" stroke={LEAF} strokeWidth="7" />
        <Face y={94} />
      </>
    ),
  },
  plantain: {
    cut: [PLANTAIN],
    art: (
      <>
        <path d={PLANTAIN} fill="#ffdc3c" />
        <path d="M24 60 C32 108 92 134 142 112 C114 146 62 140 34 104 C24 90 20 74 24 60Z" fill="#f0b400" />
        <path d="M22 26 C32 20 41 24 43 32 L26 40 C21 37 20 31 22 26Z" fill={DARK_LEAF} />
        <path d="M132 92 C146 92 152 104 144 114 L133 110 C130 104 130 97 132 92Z" fill="#7a4a1c" />
        <Face x={72} y={96} gap={15} />
      </>
    ),
  },
  nut: {
    cut: [NUT],
    art: (
      <>
        <path d={NUT} fill="#e8a854" />
        <path d="M112 72 C134 104 126 146 84 152 C122 152 142 116 122 84Z" fill="#c9843a" />
        <path d="M62 20 V50 M80 16 V54 M98 20 V50 M50 126 l6 12 M80 132 V146 M110 126 l-6 12" stroke="#b97530" strokeWidth="5" strokeLinecap="round" />
        <Face y={94} />
      </>
    ),
  },
  box: {
    cut: [BOX],
    art: (
      <>
        <path d="M24 34 H122 V148 H24Z" fill="#ff4a26" />
        <path d="M24 34 L46 12 H144 L122 34Z" fill="#ff9c84" />
        <path d="M122 34 L144 12 V122 L122 148Z" fill="#c42c0c" />
        <path d="M34 56 H112 V120 H34Z" fill="#ffe27a" />
        <path d="M36 134 H88" stroke="#ffd0c4" strokeWidth="6" strokeLinecap="round" />
        <Face x={73} y={82} />
      </>
    ),
  },
  mackerel: fish("#1667c9", "#d8f1ff", "#0c4a96", (
    <path d="M68 54 q6 10 -2 22 M82 58 q6 9 -1 20 M96 66 q5 6 0 13" stroke="#0a2f66" strokeWidth="6" strokeLinecap="round" fill="none" />
  )),
  herring: fish("#5a8fd6", "#f1f6fa", "#8db4dd", (
    <path d="M70 94 h7 M86 92 h7 M78 104 h7" stroke="#b7cede" strokeWidth="5" strokeLinecap="round" />
  )),
  hake: fish("#8a78c9", "#efe9ff", "#6a57b0", (
    <path d="M66 76 C84 72 98 76 110 82" stroke="#fff" strokeWidth="5" strokeLinecap="round" fill="none" />
  )),
  horse: fish("#12a396", "#fff0b8", "#ffb300", (
    <path d="M68 80 L112 86" stroke="#ffb300" strokeWidth="6" strokeLinecap="round" strokeDasharray="2 9" />
  )),
  croaker: fish("#ff9f1c", "#ffe9c7", "#e2571e", (
    <path d="M72 62 l5 6 M84 64 l5 6 M96 70 l4 5 M78 94 l5 5 M92 92 l5 5" stroke="#c9600f" strokeWidth="5" strokeLinecap="round" />
  )),
  stockfish: {
    cut: [STOCKFISH],
    art: (
      <>
        <path d={STOCKFISH} fill="#d9a866" />
        <path d="M80 62 L146 40 M82 78 L146 68 M80 94 L146 88" stroke="#a87436" strokeWidth="5" strokeLinecap="round" />
        <path d="M108 44 q10 22 0 48" stroke="#ff4a26" strokeWidth="7" strokeLinecap="round" fill="none" />
        <Face x={48} y={76} gap={13} />
      </>
    ),
  },
  sun: {
    cut: [SUN, "M80 4 a76 76 0 1 0 .01 0Z"],
    art: (
      <>
        <path d={RAYS} stroke="#ff8a00" strokeWidth="13" strokeLinecap="round" />
        <path d={SUN} fill="#ffc21a" />
        <path d="M42 66 C46 54 54 46 64 42" stroke="#ffe9a8" strokeWidth="7" strokeLinecap="round" fill="none" />
        <Face y={78} />
      </>
    ),
  },
} satisfies Record<string, Drawing>;

export type Character = keyof typeof CAST;
export const CHARACTERS = Object.keys(CAST) as Character[];

export function Sticker({ name, className = "", style }: { name: Character; className?: string; style?: CSSProperties }) {
  const { cut, art } = CAST[name];
  return (
    <svg viewBox="-8 -8 176 180" className={`block h-auto w-full overflow-visible ${className}`} style={style} aria-hidden="true">
      <g fill={INK} stroke={INK} strokeWidth="14" strokeLinejoin="round" opacity=".16" transform="translate(0 5)">
        {cut.map((d) => <path key={d} d={d} />)}
      </g>
      <g fill="#fff" stroke="#fff" strokeWidth="14" strokeLinejoin="round">
        {cut.map((d) => <path key={d} d={d} />)}
      </g>
      {art}
    </svg>
  );
}

const WORDS: [RegExp, Character][] = [
  [/contract|field/i, "sun"],
  [/horse/i, "horse"],
  [/mackerel|titus/i, "mackerel"],
  [/stock ?fish|okporoko|dried fish/i, "stockfish"],
  [/herring|shawa/i, "herring"],
  [/hake|panla/i, "hake"],
  [/croaker|fish|seafood/i, "croaker"],
  [/tomato/i, "tomato"],
  [/pepper|rodo|spice/i, "pepper"],
  [/onion/i, "onion"],
  [/maize|corn|agric|farm|crop/i, "corn"],
  [/yam|cassava|potato|cocoyam|tuber|garri/i, "yam"],
  [/plantain|banana|fruit/i, "plantain"],
  [/nut|beans?|egusi|soy/i, "nut"],
  [/supplement|vitamin|health|capsule|tablet|oil/i, "bottle"],
  [/tin|can\b|canned|milk|sardine|paste/i, "can"],
  [/packa|packed|carton|noodle|biscuit|cereal|spaghetti|pasta|sugar|salt/i, "box"],
  [/rice|grain|flour|raw food|bag|millet|wheat/i, "sack"],
];

/** The character that suits a product, or a steady one picked from the letters of any other name. */
export function characterFor(name: string): Character {
  const known = WORDS.find(([words]) => words.test(name));
  return known ? known[1] : anyCharacter(name);
}
export const anyCharacter = (name: string) =>
  CHARACTERS[[...name].reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 7) % CHARACTERS.length];

const BACKDROPS = ["bg-maize", "bg-pink", "bg-sky", "bg-mint", "bg-peach"];
/** A round picture for a person or customer: always the same one for the same name. */
export function Avatar({ name, className = "h-12 w-12" }: { name: string; className?: string }) {
  const colour = BACKDROPS[[...name].reduce((n, c) => n + c.codePointAt(0)!, 0) % BACKDROPS.length];
  return (
    <span className={`block shrink-0 overflow-hidden rounded-full p-1.5 ${colour} ${className}`}>
      <Sticker name={anyCharacter(name)} />
    </span>
  );
}

export function Truck({ className = "" }: { className?: string }) {
  const body = "M8 22 H118 V100 H8Z M118 46 H156 L182 74 V100 H118Z";
  return (
    <svg viewBox="-8 0 206 130" className={`block h-auto overflow-visible ${className}`} aria-hidden="true">
      <g fill="#fff" stroke="#fff" strokeWidth="13" strokeLinejoin="round">
        <path d={body} />
        <circle cx="46" cy="104" r="18" />
        <circle cx="148" cy="104" r="18" />
      </g>
      <path d="M8 22 H118 V100 H8Z" fill="#ff4a26" />
      <path d="M118 46 H156 L182 74 V100 H118Z" fill="#ffc21a" />
      <path d="M128 55 H152 L168 74 H128Z" fill="#c9efff" />
      <path d="M8 84 H118" stroke="#c42c0c" strokeWidth="7" />
      <path d="M174 84 h8" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
      <Face x={62} y={50} />
      {[46, 148].map((x) => (
        <g key={x} className="wheel">
          <circle cx={x} cy="104" r="18" fill={INK} />
          <circle cx={x} cy="104" r="8" fill="#fff" />
          <path d={`M${x} 90 V118 M${x - 14} 104 H${x + 14}`} stroke="#8f6da0" strokeWidth="3" />
        </g>
      ))}
    </svg>
  );
}
