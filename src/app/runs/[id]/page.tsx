import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RunView } from "@/components/RunView";
import { episodeName } from "@/engine/episode";
import { demoRun, runManager } from "@/server/services";

export async function generateMetadata({ params }: PageProps<"/runs/[id]">): Promise<Metadata> {
  const run = await runManager().get((await params).id);
  return { title: run ? episodeName(run) : "Run not found" };
}

export default async function RunPage({ params }: PageProps<"/runs/[id]">) {
  const { id } = await params;
  const run = await runManager().get(id);
  if (!run) notFound();
  return <RunView run={run} initialEvents={await runManager().events(id)} isDemo={demoRun() !== undefined} />;
}
