// Renders the shared catalog into what the Visual Studio extension compiles: the `Text` class and its per-language
// tables (the strings its C# shows), the command texts, the English `.vsct` (the menu) and the
// `Extension.vsixlangpack` of each other language. Satellite assemblies (the Microsoft way to localize a `.vsct` and a
// `.resx`) need `al.exe` from the .NET Framework SDK, which the Build Tools the README asks for do not carry, so the
// languages are compiled into the one assembly and the menu is retitled at run time. `scripts/generate-localization.ts`
// writes the files; a test fails when they are stale.
import { CATALOGS, expandMessage, LOCALES } from "@ide-code-walkthrough/shared/i18n";
import type { Catalog, SupportedLocale } from "@ide-code-walkthrough/shared/i18n";

/** The catalog keys the extension owns. */
export const VS_KEY_PREFIX = "vs_";

/** Keys of the other hosts that the extension shows as they are, so the wording has one home. */
export const SHARED_KEYS = [
  "manifest_display_name",
  "manifest_description",
  "reply_prompt",
  "api_key_pick_set",
  "api_key_pick_clear"
] as const;

const CULTURES = [
  ["en", "en-US"],
  ["he", "he-IL"],
  ["fr", "fr-FR"]
] as const satisfies readonly (readonly [SupportedLocale, string])[];

/** A locale of the shared catalog. */
export type CatalogLocale = SupportedLocale;

/**
 * The .NET culture of a catalog locale: what a `.vsixlangpack` folder is named by.
 *
 * @param locale - A catalog locale.
 * @returns `en-US`, `he-IL` or `fr-FR`.
 */
export function cultureOf(locale: CatalogLocale) {
  return CULTURES.find(([known]) => known === locale)?.[1] ?? "en-US";
}

const TOKEN = /@([a-z0-9_]+)@/gu;
const POSITIONAL = /\$[1-9]/u;
const MAX_ARGUMENTS = 9;
const EOL = "\n";

/** The folder of the extension project that holds the generated files. */
export const OUTPUT_FOLDER = "extension/src/CodeWalkthrough.VisualStudio/Localization";

/** The English menu the VSCT compiler reads, made from the template. */
export const VSCT_FILE = "extension/src/CodeWalkthrough.VisualStudio/CodeWalkthrough.vsct";

/** The hand-written menu the `.vsct` of every language is made from, its texts written as `@key@`. */
export const TEMPLATE_FILE = `${OUTPUT_FOLDER}/CodeWalkthrough.template.vsct`;

/**
 * The keys the extension reads.
 *
 * @returns The keys of the default catalog the extension owns or shares, in catalog order.
 */
export function extensionKeys() {
  return Object.keys(CATALOGS.en).filter(
    key => key.startsWith(VS_KEY_PREFIX) || SHARED_KEYS.some(shared => shared === key)
  );
}

function entryOf({ locale, key }: { locale: CatalogLocale; key: string }) {
  const entry: Catalog[string] | undefined = CATALOGS[locale][key];
  if (entry === undefined) {
    throw new Error(`The ${locale} catalog has no ${key}`);
  }

  return entry;
}

/**
 * The C# name of a key.
 *
 * @param key - A catalog key.
 * @returns `vs_cmd_ask` as `CmdAsk`, `manifest_display_name` as `ManifestDisplayName`.
 */
export function csharpName(key: string) {
  const bare = key.startsWith(VS_KEY_PREFIX) ? key.slice(VS_KEY_PREFIX.length) : key;
  return bare
    .split("_")
    .map(part => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join("");
}

/**
 * Whether a message takes arguments, which C# fills with `string.Format`.
 *
 * @param options - The locale and the key.
 * @returns True when the message holds `$1` to `$9`.
 */
export function hasArguments({ locale, key }: { locale: CatalogLocale; key: string }) {
  return POSITIONAL.test(
    entryOf({
      locale,
      key
    }).message
  );
}

/**
 * The text of a key as a .NET composite format string.
 *
 * @param options - The locale and the key.
 * @returns The message with its braces doubled and `$1` written as `{0}`.
 */
export function formatOf({ locale, key }: { locale: CatalogLocale; key: string }) {
  const entry = entryOf({
    locale,
    key
  });
  return expandMessage({
    entry: {
      ...entry,
      message: entry.message.replaceAll("{", "{{").replaceAll("}", "}}")
    },
    substitutions: Array.from({ length: MAX_ARGUMENTS }, (_, index) => `{${index}}`)
  });
}

/**
 * The text of a key with nothing to fill in, which a `.vsct` or a language pack holds.
 *
 * @param options - The locale and the key.
 * @returns The message.
 */
export function plainText({ locale, key }: { locale: CatalogLocale; key: string }) {
  return expandMessage({
    entry: entryOf({
      locale,
      key
    }),
    substitutions: []
  });
}

function escapeXml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

const FIRST_PRINTABLE = 0x20;
const LAST_PRINTABLE = 0x7e;
const BACKSLASH = 0x5c;
const QUOTE = 0x22;
const HEX = 16;
const UNIT_DIGITS = 4;

/** A C# string literal for any text: everything but printable ASCII is a `\u` escape of its UTF-16 unit. */
function csharpString(text: string) {
  const escaped = Array.from({ length: text.length }, (_, index) => {
    const code = text.charCodeAt(index);
    const isPlain = code >= FIRST_PRINTABLE && code <= LAST_PRINTABLE && code !== BACKSLASH && code !== QUOTE;
    return isPlain ? text.charAt(index) : `\\u${code.toString(HEX).padStart(UNIT_DIGITS, "0")}`;
  });
  return `"${escaped.join("")}"`;
}

const GENERATED_HEADER = [
  "// <auto-generated>",
  "// Generated by visualstudio/host/scripts/generate-localization.ts from shared/src/i18n/_locales: do not edit",
  "// </auto-generated>",
  "#nullable enable",
  "namespace CodeWalkthrough.VisualStudio.Localization;",
  ""
];

/**
 * `Text.g.cs`: one member per key, so a wrong key fails the C# build and not a user's session.
 *
 * @returns The file's text.
 */
export function textClassText() {
  const members = extensionKeys().map(key => {
    const name = csharpName(key);
    return hasArguments({
      locale: "en",
      key
    })
      ? `    public static string ${name}(params object[] arguments) => UiText.Format("${key}", arguments);`
      : `    public static string ${name} => UiText.Get("${key}");`;
  });
  return [
    ...GENERATED_HEADER,
    "/// <summary>Every user-visible string of the extension, from the shared catalog.</summary>",
    "internal static class Text",
    "{",
    ...members,
    "}",
    ""
  ].join(EOL);
}

/**
 * `TextTable.g.cs`: every key in every language, as .NET composite formats, for `UiText` to look up.
 *
 * @returns The file's text.
 */
export function textTableText() {
  const tables = LOCALES.flatMap(locale => [
    `        [${csharpString(locale)}] = new Dictionary<string, string>`,
    "        {",
    ...extensionKeys().map(
      key =>
        `            [${csharpString(key)}] = ${csharpString(
          formatOf({
            locale,
            key
          })
        )},`
    ),
    "        },"
  ]);
  return [
    "using System.Collections.Generic;",
    "",
    ...GENERATED_HEADER,
    "/// <summary>The extension's strings by language (the catalog locale) and key.</summary>",
    "internal static class TextTable",
    "{",
    "    public static IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> ByLanguage { get; } =",
    "        new Dictionary<string, IReadOnlyDictionary<string, string>>",
    "        {",
    ...tables,
    "        };",
    "}",
    ""
  ].join(EOL);
}

const BUTTON = /<Button [^>]*\bid="(\w+)Command"[\s\S]*?<ButtonText>@(\w+)@<\/ButtonText>/gu;

/**
 * `CommandTexts.g.cs`: the text of each command in Visual Studio's language, from the menu template, which names the
 * key of every command's `ButtonText`.
 *
 * @param template - The text of the menu template.
 * @returns The file's text.
 */
export function commandTextsText(template: string) {
  const cases = [...template.matchAll(BUTTON)].map(
    ([, command, key]) => `        CommandIds.${command} => Text.${csharpName(key ?? "")},`
  );
  return [
    ...GENERATED_HEADER,
    "/// <summary>The text of each menu command; the <c>.vsct</c> holds English, and the commands can change their text.</summary>",
    "internal static class CommandTexts",
    "{",
    "    public static string? Of(int commandId) => commandId switch",
    "    {",
    ...cases,
    "        _ => null",
    "    };",
    "}",
    ""
  ].join(EOL);
}

/**
 * A `.vsct` of a locale.
 *
 * @param options - The template and the locale.
 * @returns The template with every `@key@` replaced by that locale's text.
 */
export function vsctText({ template, locale }: { template: string; locale: CatalogLocale }) {
  return template.replaceAll(TOKEN, (_match, key: string) =>
    escapeXml(
      plainText({
        locale,
        key
      })
    )
  );
}

/**
 * The `Extension.vsixlangpack` of a locale: what the installer shows in that language.
 *
 * @param locale - A catalog locale.
 * @returns The file's text.
 */
export function langPackText(locale: CatalogLocale) {
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    "<!-- Generated by visualstudio/host/scripts/generate-localization.ts from shared/src/i18n/_locales: do not edit -->",
    '<PackageLanguagePackManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">',
    "  <Metadata>",
    `    <DisplayName>${escapeXml(
      plainText({
        locale,
        key: "manifest_display_name"
      })
    )}</DisplayName>`,
    `    <Description>${escapeXml(
      plainText({
        locale,
        key: "manifest_description"
      })
    )}</Description>`,
    "  </Metadata>",
    "</PackageLanguagePackManifest>",
    ""
  ].join(EOL);
}

/**
 * Every generated file.
 *
 * @param template - The text of the menu template.
 * @returns Each file's path under `visualstudio/` and its text.
 */
export function generatedFiles(template: string) {
  return [
    {
      path: `${OUTPUT_FOLDER}/Text.g.cs`,
      text: textClassText()
    },
    {
      path: `${OUTPUT_FOLDER}/TextTable.g.cs`,
      text: textTableText()
    },
    {
      path: `${OUTPUT_FOLDER}/CommandTexts.g.cs`,
      text: commandTextsText(template)
    },
    {
      path: `${VSCT_FILE}`,
      text: vsctText({
        template,
        locale: "en"
      })
    },
    ...LOCALES.filter(locale => locale !== "en").map(locale => ({
      path: `${OUTPUT_FOLDER}/${cultureOf(locale)}/Extension.vsixlangpack`,
      text: langPackText(locale)
    }))
  ];
}
