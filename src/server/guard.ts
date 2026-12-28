const LOCAL_HOST = /^(127\.0\.0\.1|localhost):\d+$/;

/** Stops other sites from reading the app through a domain that points to this computer. */
export function isLocalHost(request: Request): boolean {
  return LOCAL_HOST.test(request.headers.get("host") ?? "");
}

/** True only for a JSON request sent by the app's own pages, since a run costs money and uploads. */
export function isOwnPost(request: Request): boolean {
  const { headers } = request;
  return (
    isLocalHost(request) &&
    headers.get("origin") === `http://${headers.get("host")}` &&
    headers.get("content-type")?.split(";")[0]?.trim() === "application/json"
  );
}
