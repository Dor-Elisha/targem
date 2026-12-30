export type TextLook = {
  /** Plain has no line under it until it is pointed at, for what stands beside the main thing. */
  look?: "accent" | "light" | "bad" | "plain";
};

const looks = {
  accent: "font-medium text-accent underline",
  light: "font-medium text-white underline",
  bad: "text-bad underline",
  plain: "hover:underline",
};

/** Words that act, as a link or as a button. Tall enough for a finger. */
export const textLook = ({ look = "accent" }: TextLook): string =>
  `inline-flex min-h-11 items-center underline-offset-4 ${looks[look]}`;
