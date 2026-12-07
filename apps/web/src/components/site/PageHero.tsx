import type { ReactNode } from "react";
import { HeroBackdrop } from "./HeroBackdrop";

/**
 * The blue band that opens every page outside the landing page: the same field and engraved rosette as the landing
 * hero, at a height that suits a title and a sentence. It carries the id the site header watches to switch to its
 * on-blue style.
 */
export function PageHero({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <header id="hero" className="on-dark relative isolate -mt-[4.5rem] overflow-hidden bg-signal-600 pt-[4.5rem] text-white">
      <HeroBackdrop lanes={false} rosette="band" />
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-12 sm:px-6 sm:py-16">{children}</div>
    </header>
  );
}
