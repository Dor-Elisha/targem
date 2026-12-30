"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useText } from "@/components/text/TextProvider";
import { Button } from "@/components/ui/Button";
import { DownloadLink } from "@/components/ui/DownloadLink";
import { RequestError } from "@/components/ui/RequestError";
import { SelectField } from "@/components/ui/SelectField";
import { useSend } from "@/components/ui/use-send";
import type { EpisodeOption, Season, SeasonsAnswer, SeriesSuggestion } from "@/lib/series";
import { subtitlePath } from "@/lib/subtitles";
import type { Text } from "@/text";

const firstFree = (season: Season | undefined) => season?.episodes.find((episode) => !episode.blockedBy);

/** The first episode to translate, or else the first to download. */
const firstUseful = (season: Season | undefined) =>
  firstFree(season) ?? season?.episodes.find((episode) => episode.blockedBy === "finished");

const describe = ({ episode, name, blockedBy }: EpisodeOption, text: Text) =>
  [String(episode), name && text.name(name), blockedBy ? text.choose.blocks[blockedBy] : ""].filter(Boolean).join(" · ");

type EpisodeFormProps = { series: SeriesSuggestion; answer: SeasonsAnswer; canTranslate: boolean };

/** Chooses a season and an episode, starting from the first one that can be translated. */
export function EpisodeForm({ series, answer, canTranslate }: EpisodeFormProps) {
  const text = useText();
  const router = useRouter();
  const { seasons, isLibraryChecked } = answer;
  const [season, setSeason] = useState<Season | undefined>(() => seasons.find(firstFree) ?? seasons[0]);
  const [episode, setEpisode] = useState(() => firstUseful(season)?.episode);
  const { send, isPending, failure } = useSend<{ id: string }>(({ id }) => router.push(`/runs/${id}`));

  if (!season) return <p className="text-lg text-muted">{text.choose.noEpisodes}</p>;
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
          label={text.choose.season}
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
              {text.choose.seasonNumber(option.season)}
            </option>
          ))}
        </SelectField>
        <SelectField
          label={text.choose.episode}
          value={episode ?? ""}
          onChange={(event) => setEpisode(Number(event.target.value))}
        >
          {episode === undefined && <option value="">{text.choose.blocks.demo}</option>}
          {season.episodes.map((option) => (
            <option key={option.episode} value={option.episode} disabled={option.blockedBy === "demo"}>
              {describe(option, text)}
            </option>
          ))}
        </SelectField>
      </div>
      {!isLibraryChecked && (
        <p className="mt-3 text-sm text-muted">{text.choose.notChecked}</p>
      )}
      <div className="mt-6">
        {isFinished ? (
          <DownloadLink key={subtitlePath(target)} target={target} />
        ) : (
          <Button type="submit" size="big" disabled={isPending || episode === undefined || !canTranslate}>
            {text.translateToHebrew}
          </Button>
        )}
      </div>
      <RequestError failure={failure} />
    </form>
  );
}
