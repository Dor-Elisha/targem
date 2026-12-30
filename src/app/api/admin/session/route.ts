import { cookies } from "next/headers";
import { loginRequest } from "@/server/requests";
import { handleChange, problem } from "@/server/respond";
import { database, settings } from "@/server/services";
import { createOwnerSession, isPassword, mayTryLogin, ownerCookie } from "@/server/session";

/** Vercel writes this header itself, so a client cannot choose it there. */
const addressOf = (request: Request) => request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

export function POST(request: Request) {
  const { access } = settings();
  return handleChange(request, settings(), {
    schema: loginRequest,
    invalid: { code: "invalid", error: "Enter the password" },
    work: async ({ password }) => {
      if (!access) return problem(404, "unknown", "There is nothing to manage here");
      if (!(await mayTryLogin(database(), addressOf(request)))) return problem(429, "too_many_attempts", "Too many attempts. Try again in 15 minutes");
      if (!isPassword(password, access.password)) return problem(401, "wrong_password", "Wrong password");
      (await cookies()).set(ownerCookie(createOwnerSession(access.password), access.origin));
      return Response.json({});
    },
  });
}
