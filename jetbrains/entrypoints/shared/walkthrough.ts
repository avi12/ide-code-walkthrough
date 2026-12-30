import StepCard from "@/jetbrains/entrypoints/shared/step/StepCard.svelte";
import { liveWalkthrough } from "@/jetbrains/src/host/live-walkthrough.ts";
import { createWalkthrough } from "@/jetbrains/src/walkthrough.ts";

/** The one running plugin every entrypoint talks to; it starts on first use. */
export const walkthrough = liveWalkthrough(createWalkthrough({ stepEmbed: StepCard }));

// An edit of the plugin's code stops here: the next version takes the running one's place, and the pages stay open.
// Only an edit of what they follow it by goes on to them
import.meta.hot?.accept(next => {
  if (next?.["walkthrough"] !== walkthrough) {
    import.meta.hot?.invalidate();
  }
});
