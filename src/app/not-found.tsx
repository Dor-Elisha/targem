import { ButtonLink } from "@/components/ui/ButtonLink";
import { Screen } from "@/components/ui/Screen";
import { currentText } from "@/server/text";

export default async function NotFound() {
  const { notFound } = await currentText();
  return (
    <Screen title={notFound.title}>
      <ButtonLink href="/" size="big">
        {notFound.back}
      </ButtonLink>
    </Screen>
  );
}
