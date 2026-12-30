import { emptyRequest } from "@/server/requests";
import { handleChange, problem, runResponse } from "@/server/respond";
import { currentViewer, servicesForRun, settings } from "@/server/services";
import { isRevoked } from "@/server/viewer";

export async function POST(request: Request, { params }: RouteContext<"/api/runs/[id]/resume">) {
  const { id } = await params;
  return handleChange(request, settings(), {
    schema: emptyRequest,
    invalid: { code: "cannot_resume", error: "This run cannot be resumed" },
    work: async () => {
      const viewer = await currentViewer();
      if (isRevoked(viewer)) return problem(403, "invite_ended", "Your invite no longer works");
      return runResponse(await servicesForRun(viewer, id).runs.resume(id), 202);
    },
  });
}
