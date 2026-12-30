import { Budget } from "@/engine/budget";
import type { AgentContext } from "@/engine/ports";
import type { RunEventBody } from "@/engine/types";
import { FakeModel } from "@/providers/fake/fakes";

export function testContext(script: ConstructorParameters<typeof FakeModel>[0], capUsd = 3) {
  const model = new FakeModel(script);
  const budget = new Budget({ capUsd, prices: model.prices });
  const events: RunEventBody[] = [];
  const ctx = {
    model,
    budget,
    emit: (event: RunEventBody) => void events.push(event),
  } satisfies AgentContext;
  return { ctx, model, events };
}
