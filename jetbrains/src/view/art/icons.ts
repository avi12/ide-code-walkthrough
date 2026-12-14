// Where the pickers' pictures are: the effort bars come with the plugin, a model's is written once its logo is here.
import type { ModelOption, ModelView } from "@ide-code-walkthrough/shared/protocol";

import { effortIconFile } from "@/jetbrains/src/view/art/icon-art.ts";
import { createModelFiles } from "@/jetbrains/src/view/art/model-art.ts";

export interface Icons {
  effort(id: string): string;
  /** `logos` is the view's table of them; an option with none there gets the placeholder. */
  model(option: Pick<ModelOption, "icon" | "badge"> | undefined, logos?: ModelView["icons"]): string;
}

/** The pickers' pictures, from the plugin's own folder and the model files it writes. */
export function createIcons({ assetFolder, modelFolder }: { assetFolder: string; modelFolder: string }) {
  const modelFile = createModelFiles(modelFolder);
  return {
    effort: id => `${assetFolder}/${effortIconFile(id)}`,
    model: (option, logos) =>
      modelFile({
        logo: option?.icon === undefined ? undefined : logos?.[option.icon],
        badge: option?.badge
      })
  } satisfies Icons;
}
