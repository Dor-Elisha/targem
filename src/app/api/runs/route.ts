import { parseStart } from "@/server/requests";
import { handleRunRequest } from "@/server/respond";
import { runManager } from "@/server/services";

export function POST(request: Request) {
  return handleRunRequest(request, parseStart, (episode) => runManager().start(episode), 201);
}
