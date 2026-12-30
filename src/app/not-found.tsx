import { ButtonLink } from "@/components/ui/ButtonLink";
import { Screen } from "@/components/ui/Screen";

export default function NotFound() {
  return (
    <Screen title="This page does not exist">
      <ButtonLink href="/" size="big">
        Go to the start
      </ButtonLink>
    </Screen>
  );
}
