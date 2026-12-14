// Where VS Code keeps reply drafts: the page's state, so that a card loaded in a new page still has them.
import { createReplyDrafts, type ReplyDrafts, replyDraftsSchema } from "@ide-code-walkthrough/shared/chat";
import type { StepView } from "@ide-code-walkthrough/shared/protocol";
import { getWebviewApi } from "vscode-svelte/page";
import { z } from "zod";

import { HAS_VS_CODE } from "@/vscode/utils/page/host.ts";

/** Loose, as the state also holds what others keep there. */
const stateSchema = z.looseObject({
  stepDrafts: replyDraftsSchema,
  /** Saved before drafts knew which code they were about, by step key. */
  replyDrafts: z.record(z.string(), z.string()).catch({})
});

function readState() {
  return stateSchema.parse(
    z
      .looseObject({})
      .catch({})
      .parse(HAS_VS_CODE ? getWebviewApi().getState() : {})
  );
}

function keepState(changes: { stepDrafts?: ReplyDrafts; replyDrafts?: Record<string, string> }) {
  if (HAS_VS_CODE) {
    getWebviewApi().setState({
      ...readState(),
      ...changes
    });
  }
}

export const replyDrafts = createReplyDrafts({
  load: () => readState().stepDrafts,
  save: stepDrafts => keepState({ stepDrafts })
});

/** Moves a draft saved in the earlier shape to the step it was typed under. */
export function takeLegacyDraft({ key, draft }: StepView) {
  const { [key]: text, ...others } = readState().replyDrafts;
  if (text) {
    replyDrafts.write({
      key: draft,
      text
    });
    keepState({ replyDrafts: others });
  }
}
