import { expect, it } from "vitest";
import { largePoster, posterOf } from "./poster";

it("finds a larger version of a poster from the catalog, and leaves other addresses alone", () => {
  expect(largePoster(posterOf("tt1000001"))).toBe("https://images.metahub.space/poster/medium/tt1000001/img");
  expect(largePoster("https://example.com/a.jpg")).toBe("https://example.com/a.jpg");
});
