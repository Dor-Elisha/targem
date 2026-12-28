import { startRequest } from "@/server/requests";
import { handleChange, problem, runResponse } from "@/server/respond";
import { currentViewer, servicesFor, settings } from "@/server/services";

export function POST(request: Request) {
  return handleChange(request, settings(), {
    schema: startRequest,
    invalid: "Choose a series and an episode",
    work: async (episode) => {
      const viewer = await currentViewer();
      if (viewer.kind === "visitor" && viewer.hadInvite) return problem(403, "Your invite no longer works");
      return runResponse(await servicesFor(viewer).runs.start(episode), 201);
    },
  });
}
