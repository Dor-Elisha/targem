"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { RequestError } from "@/components/ui/RequestError";
import { SelectField } from "@/components/ui/SelectField";
import { useSend } from "@/components/ui/use-send";
import type { EpisodeBlock, EpisodeOption, Season, SeasonsAnswer, SeriesSuggestion } from "@/lib/series";
import { subtitlePath } from "@/lib/subtitles";

const firstFree = (season: Season | undefined) => season?.episodes.find((episode) => !episode.blockedBy);

/** The first episode to translate, or else the first to download. */
const firstUseful = (season: Season | undefined) =>
  firstFree(season) ?? season?.episodes.find((episode) => episode.blockedBy === "finished");

const blocks: Record<EpisodeBlock, string> = { finished: "Already translated", demo: "Not in the demo" };

const describe = ({ episode, name, blockedBy }: EpisodeOption) =>
  [String(episode), name, blockedBy ? blocks[blockedBy] : ""].filter(Boolean).join(" · ");

type EpisodeFormProps = { series: SeriesSuggestion; answer: SeasonsAnswer; canTranslate: boolean };

/** Chooses a season and an episode, starting from the first one that can be translated. */
export function EpisodeForm({ series, answer, canTranslate }: EpisodeFormProps) {
  const router = useRouter();
  const { seasons, isLibraryChecked } = answer;
  const [season, setSeason] = useState<Season | undefined>(() => seasons.find(firstFree) ?? seasons[0]);
  const [episode, setEpisode] = useState(() => firstUseful(season)?.episode);
  const { send, isPending, failure } = useSend<{ id: string }>(({ id }) => router.push(`/runs/${id}`));

  if (!season) return <p className="text-lg text-muted">No episodes have aired yet.</p>;
  const target = { imdb: series.imdb, season: season.season, episode: episode ?? 0 };
  const isFinished = season.episodes.some((option) => option.episode === episode && option.blockedBy === "finished");

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void send("/api/runs", { title: series.name, target });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <SelectField
          label="Season"
          autoFocus
          value={season.season}
          onChange={(event) => {
            const next = seasons.find((option) => option.season === Number(event.target.value));
            setSeason(next);
            setEpisode(firstUseful(next)?.episode);
          }}
        >
          {seasons.map((option) => (
            <option key={option.season} value={option.season}>
              Season {option.season}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Episode"
          value={episode ?? ""}
          onChange={(event) => setEpisode(Number(event.target.value))}
        >
          {episode === undefined && <option value="">{blocks.demo}</option>}
          {season.episodes.map((option) => (
            <option key={option.episode} value={option.episode} disabled={option.blockedBy === "demo"}>
              {describe(option)}
            </option>
          ))}
        </SelectField>
      </div>
      {!isLibraryChecked && (
        <p className="mt-3 text-sm text-muted">Could not check which episodes are already translated.</p>
      )}
      <div className="mt-6">
        {isFinished ? (
          <ButtonLink href={subtitlePath(target)} download size="big">
            Download subtitles
          </ButtonLink>
        ) : (
          <Button type="submit" size="big" disabled={isPending || episode === undefined || !canTranslate}>
            Translate to Hebrew
          </Button>
        )}
      </div>
      <RequestError failure={failure} />
    </form>
  );
}
