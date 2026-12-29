import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

it("asks for a terminal window when nobody can answer", () => {
  const { status, stdout, stderr } = spawnSync("npm", ["run", "--silent", "terminal"], { input: "", encoding: "utf8" });
  expect({ status, stdout, stderr }).toEqual({ status: 1, stdout: "Run this in a terminal window.\n", stderr: "" });
}, 20_000);
