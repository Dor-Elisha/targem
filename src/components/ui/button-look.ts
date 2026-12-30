export type ButtonLook = {
  look?: "main" | "quiet";
  /** Big takes the whole width, for the one thing to do on a page. Field is as tall as the field beside it. */
  size?: "normal" | "big" | "field";
};

const looks = {
  main: "bg-teal font-bold text-ink hover:bg-[#7be3d2]",
  quiet: "border-[1.5px] border-ink font-semibold text-ink hover:bg-tint",
};
const field = "min-h-14 shrink-0 px-5 active:bg-line";
const sizes = {
  main: { normal: "min-h-12 px-4 sm:px-6", big: "min-h-15 w-full px-6 text-xl sm:min-h-17 sm:text-2xl", field },
  quiet: { normal: "min-h-12 px-4 sm:px-6", big: "min-h-14 w-full px-6 text-lg", field },
};

export const buttonLook = ({ look = "main", size = "normal" }: ButtonLook): string =>
  `inline-flex items-center justify-center rounded-[10px] text-center transition-colors ${looks[look]} ${sizes[look][size]}`;
