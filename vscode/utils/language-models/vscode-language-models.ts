// VS Code's language models, the ones its Chat panel offers. Listing asks no consent; the first question does.
import { errorText } from "@ide-code-walkthrough/shared";
import { chatPicker, ChatReplyType, editorVendorNames, modelId } from "@ide-code-walkthrough/shared";
import type { ChatTransport, EditorModel, EditorModelSource } from "@ide-code-walkthrough/shared";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import * as vscode from "vscode";

import { EXTENSION_NAMESPACE } from "@/vscode/utils/ids.ts";
import { readPickerStorage } from "@/vscode/utils/language-models/picker-storage.ts";

/** The vendor an earlier version of this extension registered, which VS Code may still remember. */
const OWN_VENDOR = EXTENSION_NAMESPACE;

function transportOf(model: vscode.LanguageModelChat) {
  return {
    async ask({ prompt, signal }) {
      const cancellation = new vscode.CancellationTokenSource();
      function cancel() {
        cancellation.cancel();
      }
      signal.addEventListener("abort", cancel, { once: true });

      try {
        const response = await model.sendRequest(
          [vscode.LanguageModelChatMessage.User(prompt)],
          { justification: translate("editor_model_justification") },
          cancellation.token
        );
        let text = "";
        for await (const chunk of response.text) {
          text += chunk;
        }
        return {
          type: ChatReplyType.ANSWERED,
          text,
          conversation: undefined
        };
      } catch (error) {
        return {
          type: ChatReplyType.FAILED,
          message: errorText(error)
        };
      } finally {
        signal.removeEventListener("abort", cancel);
        cancellation.dispose();
      }
    }
  } satisfies ChatTransport;
}

/** The models VS Code's Chat picker shows, in its order. `globalStorage` is this extension's, which finds VS Code's. */
export function vscodeLanguageModels(globalStorage: vscode.Uri | undefined) {
  return {
    async models() {
      const found = await vscode.lm.selectChatModels();
      const names = editorVendorNames(vscode.extensions.all.map(extension => extension.packageJSON));
      const storage = readPickerStorage(globalStorage);
      const picker = chatPicker(key => storage.get(key));
      return found
        .map(model => ({
          model,
          vendor: model.vendor,
          vendorName: names.get(model.vendor) ?? model.vendor,
          id: model.id,
          name: model.name,
          // Set on every model, though the typed API leaves it out
          capabilities: "capabilities" in model ? model.capabilities : undefined
        }))
        .filter(entry => entry.vendor !== OWN_VENDOR && picker.isShown(entry))
        .sort((first, second) => picker.compare(first, second))
        .flatMap(entry => {
          const id = modelId(entry.id);
          return id === undefined
            ? []
            : [
                {
                  vendor: entry.vendor,
                  vendorName: entry.vendorName,
                  id,
                  name: entry.name,
                  isDefault: picker.isDefault(entry),
                  transport: transportOf(entry.model)
                } satisfies EditorModel
              ];
        });
    },
    onChange: listener => vscode.lm.onDidChangeChatModels(listener)
  } satisfies EditorModelSource;
}
