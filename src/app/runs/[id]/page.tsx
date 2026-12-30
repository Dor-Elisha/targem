import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RunView } from "@/components/run/RunView";
import { episodeName } from "@/engine/episode";
import { toRunDetails, toVisibleEvent } from "@/lib/run-view";
import { addonLinkFor, currentViewer, servicesForRun } from "@/server/services";

export async function generateMetadata({ params }: PageProps<"/runs/[id]">): Promise<Metadata> {
  const { id } = await params;
  const run = await servicesForRun(await currentViewer(), id).runs.get(id);
  return { title: run ? episodeName(run) : "Run not found" };
}

/** Read once for each request, after the run was loaded. */
const serverTime = async () => Date.now();

export default async function RunPage({ params }: PageProps<"/runs/[id]">) {
  const { id } = await params;
  const viewer = await currentViewer();
  const { runs, demo } = servicesForRun(viewer, id);
  const run = await runs.get(id);
  if (!run) notFound();
  const renderedAt = await serverTime();
  const isOverLimit = run.stop?.reason === "budget";
  return (
    <RunView
      key={run.id}
      run={toRunDetails(run)}
      initialEvents={(await runs.events(id)).map(toVisibleEvent)}
      renderedAt={renderedAt}
      isDemo={demo !== undefined}
      isVisitor={viewer.kind === "visitor"}
      canResume={!(isOverLimit && viewer.kind === "guest")}
      addon={demo ? null : addonLinkFor(viewer)}
    />
  );
}
