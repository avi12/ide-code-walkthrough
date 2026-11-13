import type { ChatHostMessage } from "@ide-code-walkthrough/shared/protocol";

import { send } from "@/vscode/webview/lib/host.ts";

import { VoiceDevices } from "./voice-devices.ts";

export type VoiceHostMessage = Extract<
  ChatHostMessage,
  { readonly type: "voiceOpen" | "voiceAudio" | "voiceFlush" | "voiceClose" }
>;

export function isVoiceHostMessage(message: ChatHostMessage): message is VoiceHostMessage {
  return (
    message.type === "voiceOpen" ||
    message.type === "voiceAudio" ||
    message.type === "voiceFlush" ||
    message.type === "voiceClose"
  );
}

let devices: VoiceDevices | undefined;

async function openDevices(workletUri: string) {
  devices?.close();
  const opened = new VoiceDevices({
    onChunk: pcm =>
      send({
        type: "voiceMic",
        pcm
      }),
    onSpeaking: isSpeaking =>
      send({
        type: "voiceSpeaking",
        isSpeaking
      })
  });
  devices = opened;
  const opening = await opened.open(workletUri);
  const isWanted = devices === opened;
  if (opening.kind === "opened" && !isWanted) {
    opened.close();
  } else if (opening.kind === "opened") {
    send({ type: "voiceDevicesReady" });
  } else if (isWanted) {
    send({
      type: "voiceDevicesFailed",
      reason: opening.reason
    });
  }
}

/** What the host asks of the microphone and speakers; they live here because only a page can open them. */
export function handleVoiceMessage(message: VoiceHostMessage) {
  switch (message.type) {
    case "voiceOpen":
      void openDevices(message.workletUri);
      return;
    case "voiceAudio":
      devices?.play(message.pcm);
      return;
    case "voiceFlush":
      devices?.flush();
      return;
    case "voiceClose":
      devices?.close();
      devices = undefined;
      return;
  }
}
