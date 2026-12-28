export function HebrewLines({ lines }: { lines: string[] }) {
  return (
    <span dir="rtl" lang="he" className="block w-fit max-w-full whitespace-pre-line">
      {lines.join("\n")}
    </span>
  );
}
