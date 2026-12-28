"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { EpisodeBlock, EpisodeOption, Season, SeasonsAnswer, SeriesSuggestion } from "@/lib/series";
import { Button } from "./Button";
import { RequestError } from "./RequestError";
import { SelectField } from "./SelectField";
import { usePostRun } from "./use-post-run";

const firstFree = (season: Season | undefined) => season?.episodes.find((episode) => !episode.blockedBy);

const blocks: Record<EpisodeBlock, { one: string; all: string }> = {
  cloud: { one: "In the cloud", all: "All in the cloud" },
  demo: { one: "Not in the demo", all: "Not in the demo" },
};

const describe = ({ episode, name, blockedBy }: EpisodeOption) =>
  [String(episode), name, blockedBy ? blocks[blockedBy].one : ""].filter(Boolean).join(" · ");

/** Chooses a season and an episode, starting from the first one that can be translated. */
export function EpisodeForm({ series, answer }: { series: SeriesSuggestion; answer: SeasonsAnswer }) {
  const router = useRouter();
  const { seasons, isCloudChecked } = answer;
  const [season, setSeason] = useState<Season | undefined>(() => seasons.find(firstFree) ?? seasons[0]);
  const [episode, setEpisode] = useState(() => firstFree(season)?.episode);
  const { send, isPending, failure } = usePostRun((id) => router.push(`/runs/${id}`));

  const block = season?.episodes[0]?.blockedBy;
  if (!season) return <p className="mt-6 text-muted">No episodes have aired yet.</p>;

  return (
    <form
      className="mt-6"
      onSubmit={(event) => {
        event.preventDefault();
        const target = { imdb: series.imdb, season: season.season, episode };
        void send("/api/runs", { title: series.name, target });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
        <SelectField
          label="Season"
          autoFocus
          value={season.season}
          onChange={(event) => {
            const next = seasons.find((option) => option.season === Number(event.target.value));
            setSeason(next);
            setEpisode(firstFree(next)?.episode);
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
          {episode === undefined && <option value="">{block && blocks[block].all}</option>}
          {season.episodes.map((option) => (
            <option key={option.episode} value={option.episode} disabled={option.blockedBy !== null}>
              {describe(option)}
            </option>
          ))}
        </SelectField>
      </div>
      {!isCloudChecked && (
        <p className="mt-3 text-sm text-muted">Could not check which episodes are already in the cloud.</p>
      )}
      <div className="mt-5">
        <Button type="submit" disabled={isPending || episode === undefined}>
          Translate
        </Button>
      </div>
      <RequestError failure={failure} />
    </form>
  );
}
