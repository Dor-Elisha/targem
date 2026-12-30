import { PlayDemo } from "@/components/run/PlayDemo";
import { Section } from "@/components/ui/Section";
import { Poster } from "@/components/ui/Poster";
import type { Episode } from "@/engine/episode";
import type { SeriesSuggestion } from "@/lib/series";

/** The one episode that anyone can watch being translated. */
export function DemoOffer({ title, target, series }: Episode & { series: SeriesSuggestion }) {
  return (
    <Section title="See how it works">
      <div className="mt-3 flex items-center gap-3 border-t border-line pt-4 sm:gap-5">
        <Poster src={series.poster} />
        <p className="min-w-0 whitespace-nowrap max-[22rem]:whitespace-normal">
          <span className="block font-semibold sm:text-xl">{title}</span>
          <span className="text-sm text-muted sm:text-[1.05rem]">
            Season {target.season}, episode {target.episode}
          </span>
        </p>
        <div className="ms-auto shrink-0">
          <PlayDemo episode={{ title, target }}>Play the demo</PlayDemo>
        </div>
      </div>
    </Section>
  );
}
