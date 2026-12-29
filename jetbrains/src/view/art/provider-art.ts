// The marks of the companies whose voices can be picked, as files, which is what the IDE draws.
import { providerSvg } from "@ide-code-walkthrough/shared/page/provider-logos.ts";

import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";

/** The file name of a company's mark. */
export function providerIconFile(provider: VoiceProvider) {
  return `provider-${provider}.svg`;
}

/** Every company's mark, for the build to write. */
export function providerArt() {
  return Object.values(VoiceProvider).map(provider => ({
    file: providerIconFile(provider),
    content: providerSvg(provider)
  }));
}
