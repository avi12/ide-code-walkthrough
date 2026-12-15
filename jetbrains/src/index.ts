export { pluginConfig, pluginSettings } from "@/jetbrains/src/config/plugin-settings.ts";
export type { StepEmbedProps } from "@/jetbrains/src/ide/editor-calls.ts";
export type { VerifyResult } from "@/jetbrains/src/settings/provider-verify.ts";
export {
  AgentKind,
  CONFIG_KEYS,
  MIC_MODES,
  micModeNames,
  PreviewKind
} from "@/jetbrains/src/settings/settings-form.ts";
export type {
  AgentEntry,
  FormValues,
  Preview,
  SaveSetting,
  SettingsForm
} from "@/jetbrains/src/settings/settings-form.ts";
export type { VoiceCatalog } from "@ide-code-walkthrough/shared";
export { createWalkthrough } from "@/jetbrains/src/walkthrough.ts";
export type { ChatBinding, Running, Walkthrough } from "@/jetbrains/src/walkthrough.ts";
