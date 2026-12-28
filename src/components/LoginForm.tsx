"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "./Button";
import { RequestError } from "./RequestError";
import { TextField } from "./TextField";
import { useSend } from "./use-send";

export function LoginForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const { send, isPending, failure } = useSend(() => router.refresh());
  return (
    <form
      className="mt-8 max-w-sm"
      onSubmit={(event) => {
        event.preventDefault();
        void send("/api/admin/session", { password });
      }}
    >
      <TextField
        label="Password"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <div className="mt-5">
        <Button type="submit" disabled={isPending}>
          Log in
        </Button>
      </div>
      <RequestError failure={failure} />
    </form>
  );
}
