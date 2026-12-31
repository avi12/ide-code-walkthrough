import type { ThemedIcon } from "@ide-code-walkthrough/shared/page/themed-icon.ts";
// Where the pictures are: the plugin comes with its own, a model's is written once its logo is here.
import type { ModelOption, ModelView } from "@ide-code-walkthrough/shared/protocol";
import { runtime } from "intellij-svelte/web-apis";

import { effortIconFile, ICON_FOLDER } from "@/jetbrains/src/view/art/icon-art.ts";
import type { ModelFile } from "@/jetbrains/src/view/art/model-art.ts";
import { themedIconFile } from "@/jetbrains/src/view/art/themed-art.ts";

export interface Icons {
  effort(id: string): string;
  /** `logos` is the view's table of them; an option with none there gets the placeholder. */
  model(option: Pick<ModelOption, "icon" | "badge"> | undefined, logos?: ModelView["icons"]): string;
}

/** The address of a picture the plugin comes with, by the name of its file. */
export function iconUrl(file: string) {
  return runtime.getURL(`${ICON_FOLDER}/${file}`);
}

/** The address of an icon drawn for both kinds of theme. */
export function themedIconUrl(icon: ThemedIcon) {
  return iconUrl(themedIconFile(icon));
}

/** The pickers' pictures: the plugin's own, and the ones `modelFile` writes. */
export function createIcons(modelFile: ModelFile) {
  return {
    effort: id => iconUrl(effortIconFile(id)),
    model: (option, logos) =>
      modelFile({
        logo: option?.icon === undefined ? undefined : logos?.[option.icon],
        badge: option?.badge
      })
  } satisfies Icons;
}
