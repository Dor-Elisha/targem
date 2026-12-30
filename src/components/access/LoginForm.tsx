"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useText } from "@/components/text/TextProvider";
import { Button } from "@/components/ui/Button";
import { RequestError } from "@/components/ui/RequestError";
import { TextField } from "@/components/ui/TextField";
import { useSend } from "@/components/ui/use-send";

export function LoginForm() {
  const text = useText();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const { send, isPending, failure } = useSend(() => router.refresh());
  return (
    <form
      className="max-w-sm"
      onSubmit={(event) => {
        event.preventDefault();
        void send("/api/admin/session", { password });
      }}
    >
      <TextField
        label={text.admin.password}
        type="password"
        dir="ltr"
        autoComplete="current-password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <div className="mt-5">
        <Button type="submit" disabled={isPending}>
          {text.admin.logIn}
        </Button>
      </div>
      <RequestError failure={failure} />
    </form>
  );
}
