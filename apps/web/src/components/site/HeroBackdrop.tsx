import type { CSSProperties } from "react";

/**
 * The movement behind the hero: faint circles (people) and squares (agents) travelling left to right along a few
 * tilted lanes, like payments on their way to the same place. Pure CSS; the shapes are outlines at low opacity so the
 * headline stays the loudest thing. With reduced motion they sit still, spread along their lanes. Behind them is
 * the watermark rosette.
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

/**
 * The rosette's rings, in a 1000-unit box. Ring 0 is a true circle; each ring after it is larger, has squarer corners,
 * sits closer to its neighbour and is turned a few degrees more, which gives the engraved, twisting look.
 */
const RING_COUNT = 34;
const RINGS = Array.from({ length: RING_COUNT }, (_, i) => {
  const t = i / (RING_COUNT - 1);
  const half = 46 + 430 * Math.pow(t, 0.82);
  const squareness = Math.pow(t, 1.5) * 0.86;
  return {
    half: Number(half.toFixed(1)),
    corner: Number((half * (1 - squareness)).toFixed(1)),
    turn: Number((t * 58).toFixed(1)),
    opacity: Number((0.26 - 0.2 * t).toFixed(3)),
  };
});

// Where the rosette is centred and how large it is, for each kind of blue surface.
const ROSETTE = {
  hero: "top-[78%] left-1/2 h-[92rem] w-[92rem] lg:top-[70%] lg:left-[74%] lg:h-[118rem] lg:w-[118rem]",
  band: "top-1/2 left-[85%] h-[64rem] w-[64rem] lg:left-[80%] lg:h-[80rem] lg:w-[80rem]",
  page: "top-1/2 left-1/2 h-[92rem] w-[92rem] lg:h-[110rem] lg:w-[110rem]",
  side: "top-[88%] left-1/2 h-[44rem] w-[44rem]",
} as const;

export function HeroBackdrop({ lanes = true, rosette = "hero" }: { lanes?: boolean; rosette?: keyof typeof ROSETTE }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      {/* Wider than the hero and tilted, so lanes run slightly uphill and never show an end. */}
      {lanes && (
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
      )}
      {/*
        The watermark, engraved like the rosette on a banknote: fine rings that start as a circle (a person) at the
        centre and square off (an agent) as they grow, each turned a little further than the last. It is centred
        behind the receipt on the landing page, the place every payment there ends up, and turns very slowly.
      */}
      <div className={`absolute -translate-x-1/2 -translate-y-1/2 ${ROSETTE[rosette]}`}>
        <svg viewBox="-500 -500 1000 1000" className="rosette h-full w-full" fill="none" stroke="white">
          {RINGS.map((r) => (
            <rect
              key={r.half}
              x={-r.half}
              y={-r.half}
              width={r.half * 2}
              height={r.half * 2}
              rx={r.corner}
              strokeOpacity={r.opacity}
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
              transform={`rotate(${r.turn})`}
            />
          ))}
        </svg>
      </div>
      {/* Calm the area behind the headline and keep the edges from looking busy. */}
      {rosette === "hero" && (
        <div className="absolute inset-0 bg-[radial-gradient(60%_55%_at_30%_30%,var(--color-signal-600)_0%,transparent_100%)] opacity-70" />
      )}
    </div>
  );
}
