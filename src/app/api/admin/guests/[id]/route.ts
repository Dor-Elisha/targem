import { emptyRequest } from "@/server/requests";
import { handleChange, problem } from "@/server/respond";
import { currentViewer, guests, settings } from "@/server/services";

export async function DELETE(request: Request, { params }: RouteContext<"/api/admin/guests/[id]">) {
  const { id } = await params;
  return handleChange(request, settings(), {
    schema: emptyRequest,
    invalid: { code: "unknown", error: "This guest could not be removed" },
    work: async () => {
      if (!settings().access || (await currentViewer()).kind !== "owner") return problem(403, "log_in_again", "Log in again");
      await guests().revoke(id);
      return Response.json({});
    },
  });
}
