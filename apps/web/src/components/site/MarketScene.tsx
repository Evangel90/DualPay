import type { CSSProperties, ReactNode } from "react";

/**
 * The watermark above the landing headline: a high street engraved in fine white line, like the vignette on a
 * banknote. People (round heads) and agents (square heads) do business side by side: an agent collects a parcel at
 * the API kiosk while a person pays at its screen, two share a table in the café, an agent taps to pay at the market
 * stall while a person waits with a bag and a receipt prints, and others walk the pavement. The pavement is the
 * scene's bottom edge, so the street stands on whatever comes below it.
 *
 * Figures are filled with the hero blue so they hide the lines behind them; the whole drawing is faded as one layer.
 * With reduced motion everyone stands still and the receipt stays printed.
 */

const BLUE = { fill: "var(--color-signal-600)" } as const;

function Person({ x, y = 330, flip = false, bag = false }: { x: number; y?: number; flip?: boolean; bag?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`} style={BLUE}>
      <path d="M-4 -18 L-6 0 M4 -18 L6 0" />
      <path d="M-9 -38 Q-12 -22 -8 -18 L8 -18 Q12 -22 9 -38 Q0 -43 -9 -38 Z" />
      <circle cx="0" cy="-50" r="8" />
      <path d="M8 -34 L15 -23" />
      {bag && <path d="M11 -23 H23 L22 -10 H12 Z M14 -23 Q17 -29 20 -23" />}
    </g>
  );
}

function Agent({ x, y = 330, flip = false, parcel = false }: { x: number; y?: number; flip?: boolean; parcel?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`} style={BLUE}>
      <path d="M-4 -18 L-5 0 M4 -18 L5 0" />
      <rect x="-9" y="-40" width="18" height="22" rx="2" />
      <rect x="-8" y="-58" width="16" height="15" rx="2" />
      <path d="M0 -58 V-64 M-3 -51 H5" />
      <circle cx="0" cy="-66" r="2" />
      <path d="M9 -34 L16 -26" />
      {parcel && <path d="M12 -30 H26 V-17 H12 Z M12 -24 H26 M19 -30 V-17" />}
    </g>
  );
}

/** Someone walking the length of the pavement. Positions are in scene units; reduced motion leaves them at `rest`. */
function Walker({ from, to, seconds, offset, children }: { from: number; to: number; seconds: number; offset: number; children: ReactNode }) {
  const style = {
    "--from": `${from}px`,
    "--to": `${to}px`,
    "--rest": `${from + (to - from) * offset}px`,
    "--t": `${seconds}s`,
    "--delay": `${-offset * seconds}s`,
  } as CSSProperties;
  return (
    <g className="scene-walk" style={style}>
      <g className="scene-bob">{children}</g>
    </g>
  );
}

/** An awning of alternating plain and hatched stripes with a scalloped edge. */
function Awning({ x, y, width, flare, depth, stripes }: { x: number; y: number; width: number; flare: number; depth: number; stripes: number }) {
  const top = width / stripes;
  const bottom = (width + flare * 2) / stripes;
  return (
    <g>
      {Array.from({ length: stripes }, (_, i) => {
        const t0 = x + i * top;
        const b0 = x - flare + i * bottom;
        const b1 = b0 + bottom;
        return (
          <path
            key={i}
            d={`M${t0} ${y} H${t0 + top} L${b1} ${y + depth} Q${(b0 + b1) / 2} ${y + depth + 9} ${b0} ${y + depth} Z`}
            fill={i % 2 ? "url(#dp-hatch)" : "var(--color-signal-600)"}
          />
        );
      })}
    </g>
  );
}

export function MarketScene({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 116 1000 216"
      className={`pointer-events-none block max-w-full overflow-visible opacity-[0.34] ${className}`}
      fill="none"
      stroke="white"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <pattern id="dp-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="5" height="5" fill="var(--color-signal-600)" stroke="none" />
          <line x1="0" y1="0" x2="0" y2="5" strokeWidth="1" />
        </pattern>
        <linearGradient id="dp-fade" x1="0" x2="1">
          <stop offset="0" stopColor="black" />
          <stop offset="0.1" stopColor="white" />
          <stop offset="0.9" stopColor="white" />
          <stop offset="1" stopColor="black" />
        </linearGradient>
        <mask id="dp-scene-mask" maskUnits="userSpaceOnUse" x="-100" y="-100" width="1200" height="540">
          <rect x="-100" y="-100" width="1200" height="540" fill="url(#dp-fade)" stroke="none" />
        </mask>
      </defs>

      <g mask="url(#dp-scene-mask)">
        {/* The API kiosk: an agent collects a parcel from the lockers while a person pays at the screen. */}
        <g style={BLUE}>
          <path d="M44 330 V178 H248 V330" />
          <rect x="34" y="168" width="224" height="10" />
          <rect x="98" y="148" width="96" height="18" rx="2" />
          <text x="146" y="161" textAnchor="middle" fontSize="11" fontWeight="600" fill="white" stroke="none" letterSpacing="0.5">
            HTTP 402
          </text>
          <rect x="58" y="194" width="100" height="66" rx="3" />
          <path d="M70 208 H112 M70 220 H136 M70 232 H98 M70 244 H124" strokeWidth="1" />
          <rect x="176" y="190" width="60" height="128" />
          <path d="M196 190 V318 M216 190 V318 M176 211 H236 M176 232 H236 M176 253 H236 M176 274 H236 M176 295 H236" strokeWidth="1" />
          <path d="M216 232 L230 226 V247 L216 253" />
        </g>
        <Person x={100} />
        <path d="M108 296 L118 262" />
        <Agent x={222} flip parcel />

        {/* The boutique. */}
        <g style={BLUE}>
          <path d="M296 330 V176 H504 V330" />
          <rect x="290" y="150" width="220" height="26" />
          <rect x="360" y="155" width="80" height="16" rx="2" />
          <circle cx="388" cy="163" r="5" />
          <rect x="403" y="158" width="10" height="10" rx="1" />
          <Awning x={296} y={186} width={208} flare={12} depth={26} stripes={8} />
          <rect x="310" y="228" width="124" height="92" rx="2" />
          <path d="M372 228 V320 M310 312 H434" />
          {/* A dress on a stand and a hanging bag in the window. */}
          <path d="M340 248 Q341 244 344 244 Q347 244 348 248 L352 262 L358 296 H330 L336 262 Z M344 296 V310 M336 310 H352" />
          <path d="M396 250 V256 M388 262 H404 L402 282 H390 Z M392 262 Q396 254 400 262" />
          <rect x="446" y="226" width="44" height="104" rx="2" />
          <rect x="452" y="234" width="32" height="38" rx="1" />
          <circle cx="483" cy="284" r="1.6" />
        </g>

        {/* A lamp post between the boutique and the café. */}
        <path d="M519 330 V196 Q519 186 529 186 H534 M519 322 H513 M519 322 H525" />
        <path d="M528 186 L524 198 H544 L540 186 Z" style={BLUE} />

        {/* The café, with a person and an agent sharing a table in the window. */}
        <g style={BLUE}>
          <path d="M548 330 V130 H730 V330" />
          <rect x="540" y="122" width="198" height="8" />
          {[566, 621, 676].map((x) => (
            <g key={x}>
              <path d={`M${x} 172 V152 A18 18 0 0 1 ${x + 36} 152 V172 Z M${x + 18} 134 V172 M${x} 158 H${x + 36}`} />
              <path d={`M${x - 4} 175 H${x + 40}`} />
            </g>
          ))}
          <path d="M548 180 H730" />
          <rect x="574" y="186" width="130" height="18" rx="2" />
          <path d="M630 191 H644 V198 Q644 201 641 201 H633 Q630 201 630 198 Z M644 193 Q648 193 648 196 Q648 199 644 199" />
          <path d="M652 191 H664 M652 196 H672" strokeWidth="1" />
          <rect x="560" y="214" width="104" height="104" rx="2" />
          <path d="M560 300 H664" />
        </g>
        <g>
          <path d="M588 286 H636 M612 286 V300 M604 300 H620" />
          <path d="M607 281 H613 V286 H607 Z" />
          <Person x={583} y={300} />
          <Agent x={641} y={300} flip />
        </g>
        <g style={BLUE}>
          <rect x="676" y="222" width="42" height="108" rx="2" />
          <rect x="682" y="230" width="30" height="40" rx="1" />
          <circle cx="680" cy="282" r="1.6" />
        </g>

        {/* The market stall, where an agent taps to pay and a receipt prints. */}
        <g>
          <path d="M762 330 V152 M984 330 V152" />
          <path d="M752 152 L873 126 L994 152 Z" style={BLUE} />
          <path d="M790 144 L873 131 L956 144" strokeOpacity="0.6" strokeWidth="1" />
          <Awning x={752} y={152} width={242} flare={0} depth={24} stripes={9} />
          <path d="M846 185 V192 M900 185 V192" />
          <rect x="834" y="192" width="78" height="20" rx="2" style={BLUE} />
          <text x="873" y="206.5" textAnchor="middle" fontSize="12" fontWeight="600" fill="white" stroke="none" letterSpacing="0.5">
            tUSD8
          </text>
          <Person x={926} y={300} />
          <rect className="scene-receipt" x="853" y="226" width="16" height="16" style={BLUE} />
          <path className="scene-receipt" d="M856 231 H866 M856 235 H863" strokeWidth="0.9" />
          <rect x="848" y="240" width="26" height="22" rx="2" style={BLUE} />
          <rect x="852" y="244" width="18" height="8" rx="1" />
          <path d="M766 262 H980" strokeWidth="2" />
          <rect x="772" y="262" width="202" height="68" style={BLUE} />
          <path d="M806 262 V330 M840 262 V330 M874 262 V330 M908 262 V330 M942 262 V330" strokeOpacity="0.6" strokeWidth="1" />
          {/* A crate of fruit on the counter. */}
          <rect x="890" y="246" width="40" height="16" style={BLUE} />
          <path d="M890 254 H930" strokeOpacity="0.6" strokeWidth="1" />
          <circle cx="899" cy="243" r="5" style={BLUE} />
          <circle cx="910" cy="242" r="5" style={BLUE} />
          <circle cx="921" cy="243" r="5" style={BLUE} />
          <Person x={786} bag />
          <Agent x={826} />
          <path d="M835 296 L846 266" />
          <circle className="scene-coin" cx="846" cy="262" r="3.5" fill="white" stroke="none" />
        </g>

        {/* The pavement. */}
        <path d="M-100 330 H1100" />

        {/* Passers-by. */}
        <Walker from={-80} to={1080} seconds={52} offset={0.22}>
          <Person x={0} bag />
        </Walker>
        <Walker from={-80} to={1080} seconds={64} offset={0.61}>
          <Agent x={0} parcel />
        </Walker>
        <Walker from={1080} to={-80} seconds={58} offset={0.4}>
          <Person x={0} flip />
        </Walker>
        <Walker from={1080} to={-80} seconds={70} offset={0.86}>
          <Agent x={0} flip />
        </Walker>
        <Walker from={-80} to={1080} seconds={44} offset={0.05}>
          <Agent x={0} />
        </Walker>
      </g>
    </svg>
  );
}
