import { createWalkthrough } from "#core";
import StepCard from "@/jetbrains/entrypoints/shared/step/StepCard.svelte";

/** The one running plugin every entrypoint talks to; it starts on first use. */
export const walkthrough = createWalkthrough({ stepEmbed: StepCard });

// An edit that makes a new one must not leave this one watching and regenerating beside it
import.meta.hot?.dispose(() => walkthrough.dispose({ isSwapped: true }));
