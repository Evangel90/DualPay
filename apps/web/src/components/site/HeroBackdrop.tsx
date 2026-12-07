import type { CSSProperties } from "react";

/**
 * The movement behind the hero: faint circles (people) and squares (agents) travelling left to right along a few
 * tilted lanes, like payments on their way to the same place. Pure CSS; the shapes are outlines at low opacity so the
 * headline stays the loudest thing. With reduced motion they sit still, spread along their lanes. Behind the lanes'
 * end sits the logo itself as a large watermark.
 */
type Traveller = { lane: number; kind: "person" | "agent"; size: number; seconds: number; start: number; filled?: boolean };

// Lane positions, as a percentage of the hero's height.
const LANES = [9, 24, 41, 58, 76, 91];

const TRAVELLERS: Traveller[] = [
  { lane: 0, kind: "person", size: 18, seconds: 64, start: 0.12 },
  { lane: 0, kind: "agent", size: 30, seconds: 64, start: 0.63, filled: true },
  { lane: 1, kind: "agent", size: 22, seconds: 48, start: 0.34 },
  { lane: 1, kind: "person", size: 44, seconds: 48, start: 0.82 },
  { lane: 2, kind: "person", size: 26, seconds: 72, start: 0.05, filled: true },
  { lane: 2, kind: "agent", size: 16, seconds: 72, start: 0.52 },
  { lane: 3, kind: "agent", size: 38, seconds: 56, start: 0.22 },
  { lane: 3, kind: "person", size: 20, seconds: 56, start: 0.71 },
  { lane: 4, kind: "person", size: 34, seconds: 80, start: 0.44 },
  { lane: 4, kind: "agent", size: 24, seconds: 80, start: 0.93, filled: true },
  { lane: 5, kind: "agent", size: 18, seconds: 60, start: 0.16 },
  { lane: 5, kind: "person", size: 28, seconds: 60, start: 0.58 },
];

export function HeroBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      {/* Wider than the hero and tilted, so lanes run slightly uphill and never show an end. */}
      <div className="absolute -inset-x-[15%] inset-y-0 -rotate-6">
        {LANES.map((top) => (
          <span key={top} className="absolute inset-x-0 h-px bg-white/[0.07]" style={{ top: `${top}%` }} />
        ))}
        {TRAVELLERS.map((t, i) => (
          <span
            key={i}
            className={`lane-traveller absolute border-[1.5px] border-white/25 ${t.kind === "person" ? "rounded-full" : "rounded-[12%]"} ${
              t.filled ? "bg-white/10" : ""
            }`}
            style={
              {
                top: `calc(${LANES[t.lane]}% - ${t.size / 2}px)`,
                width: t.size,
                height: t.size,
                "--x": `${t.start * 100}%`,
                "--t": `${t.seconds}s`,
                "--delay": `${-t.start * t.seconds}s`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      {/* The logo as a watermark: the tile with its two doors, large and cropped by the hero's right edge. */}
      <svg
        viewBox="0 0 32 32"
        className="absolute top-[4%] -right-[12%] h-[46rem] w-[46rem] max-w-none text-white sm:-right-[6%] lg:top-[-6%] lg:h-[58rem] lg:w-[58rem]"
        fill="none"
      >
        <rect x="0.25" y="0.25" width="31.5" height="31.5" rx="7.75" fill="currentColor" fillOpacity="0.035" stroke="currentColor" strokeOpacity="0.14" strokeWidth="0.12" />
        <circle cx="11" cy="16" r="4.5" fill="currentColor" fillOpacity="0.07" />
        <rect x="17.5" y="11.5" width="9" height="9" rx="2" fill="currentColor" fillOpacity="0.07" />
      </svg>
      {/* Calm the area behind the headline and keep the edges from looking busy. */}
      <div className="absolute inset-0 bg-[radial-gradient(60%_55%_at_30%_30%,var(--color-signal-600)_0%,transparent_100%)] opacity-70" />
    </div>
  );
}
