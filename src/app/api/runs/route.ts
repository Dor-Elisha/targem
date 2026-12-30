import { startRequest } from "@/server/requests";
import { handleChange, problem, runResponse } from "@/server/respond";
import { currentViewer, servicesFor, settings } from "@/server/services";
import { isRevoked } from "@/server/viewer";

export function POST(request: Request) {
  return handleChange(request, settings(), {
    schema: startRequest,
    invalid: { code: "invalid", error: "Choose what to translate" },
    work: async (video) => {
      const viewer = await currentViewer();
      if (isRevoked(viewer)) return problem(403, "invite_ended", "Your invite no longer works");
      return runResponse(await servicesFor(viewer).runs.start(video), 201);
    },
  });
}
