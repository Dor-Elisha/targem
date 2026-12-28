import { handleRunRequest } from "@/server/respond";
import { runManager } from "@/server/services";

const nothingToParse = () => ({ ok: true, value: null }) as const;

export async function POST(request: Request, { params }: RouteContext<"/api/runs/[id]/resume">) {
  const { id } = await params;
  return handleRunRequest(request, nothingToParse, () => runManager().resume(id), 202);
}
