import { setLocale, translate } from "@ide-code-walkthrough/shared/i18n";
import { afterEach, describe, expect, it } from "vitest";

import { linkButton } from "@/vscode/utils/native/pickers.ts";

afterEach(() => setLocale("en"));

describe("a button that opens a page", () => {
  it("speaks the language the extension was started in", () => {
    const english = translate("agent_website");
    setLocale("fr");
    expect(linkButton("agent_website").tooltip).toBe(translate("agent_website"));
    expect(linkButton("agent_website").tooltip).not.toBe(english);
  });
});
