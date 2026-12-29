/** Names and messages from outside may hold codes that move the cursor or turn the text around. */
export const clean = (text: string): string =>
  text
    // A whole escape sequence first, because its letters would stay behind.
    .replace(/\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|.)?/g, "")
    .replace(/\s+/g, " ")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .trim();
