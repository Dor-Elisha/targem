import { parseStart } from "@/server/requests";
import { handleRunRequest } from "@/server/respond";
import { runManager } from "@/server/services";

export function POST(request: Request) {
  return handleRunRequest(request, parseStart, (run) => runManager().start(run), 201);
}
