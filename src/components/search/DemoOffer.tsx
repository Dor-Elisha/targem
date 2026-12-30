import { PlayDemo } from "@/components/run/PlayDemo";
import { Section } from "@/components/ui/Section";
import { Poster } from "@/components/ui/Poster";
import type { Episode } from "@/engine/video";
import type { SeriesSuggestion } from "@/lib/series";
import { currentText } from "@/server/text";

/** The one episode that anyone can watch being translated. */
export async function DemoOffer({ title, target, series }: Episode & { series: SeriesSuggestion }) {
  const text = await currentText();
  return (
    <Section title={text.home.demoTitle}>
      <div className="mt-3 flex items-center gap-3 border-t border-line pt-4 sm:gap-5">
        <Poster src={series.poster} />
        <p className="min-w-0 whitespace-nowrap max-[22rem]:whitespace-normal">
          <span className="block font-semibold sm:text-xl">{text.name(title)}</span>
          <span className="text-sm text-muted sm:text-[1.05rem]">
            {text.episodeInSeries(target.season, target.episode)}
          </span>
        </p>
        <div className="ms-auto shrink-0">
          <PlayDemo episode={{ title, target }}>{text.home.playDemo}</PlayDemo>
        </div>
      </div>
    </Section>
  );
}
