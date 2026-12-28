import { parseResume } from "@/server/requests";
import { handleRunRequest } from "@/server/respond";
import { runManager } from "@/server/services";

export async function POST(request: Request, { params }: RouteContext<"/api/runs/[id]/resume">) {
  const { id } = await params;
  return handleRunRequest(request, parseResume, ({ capUsd }) => runManager().resume(id, capUsd), 202);
}
