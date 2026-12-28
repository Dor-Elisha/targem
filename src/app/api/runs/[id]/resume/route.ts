import { emptyRequest } from "@/server/requests";
import { handleChange, runResponse } from "@/server/respond";
import { currentViewer, servicesForRun, settings } from "@/server/services";

export async function POST(request: Request, { params }: RouteContext<"/api/runs/[id]/resume">) {
  const { id } = await params;
  return handleChange(request, settings(), {
    schema: emptyRequest,
    invalid: "This run cannot be resumed",
    work: async () => runResponse(await servicesForRun(await currentViewer(), id).runs.resume(id), 202),
  });
}
