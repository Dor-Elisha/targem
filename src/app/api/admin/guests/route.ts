import { inviteRequest } from "@/server/requests";
import { handleChange, problem } from "@/server/respond";
import { currentViewer, guests, settings } from "@/server/services";

export function POST(request: Request) {
  const { access } = settings();
  return handleChange(request, settings(), {
    schema: inviteRequest,
    invalid: { code: "invalid", error: "Enter a name and a number of episodes" },
    work: async ({ name, episodes }) => {
      if (!access || (await currentViewer()).kind !== "owner") return problem(403, "log_in_again", "Log in again");
      const { token } = await guests().invite(name, episodes);
      return Response.json({ url: `${access.origin}/invite/${token}` }, { status: 201 });
    },
  });
}
