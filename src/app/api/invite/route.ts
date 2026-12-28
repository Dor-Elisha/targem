import { cookies } from "next/headers";
import { acceptRequest } from "@/server/requests";
import { handleChange, problem } from "@/server/respond";
import { guests, settings } from "@/server/services";
import { guestCookie } from "@/server/session";

/** Turns an invite link into access for this browser. */
export function POST(request: Request) {
  const { access } = settings();
  return handleChange(request, settings(), {
    schema: acceptRequest,
    invalid: "This link no longer works",
    work: async ({ token }) => {
      if (!access || !(await guests().find(token))) return problem(404, "This link no longer works");
      (await cookies()).set(guestCookie(token, access.origin));
      return Response.json({});
    },
  });
}
