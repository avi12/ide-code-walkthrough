<script lang="ts">
  import { ClipEventName } from "@/shared/src/page/clip-audio.ts";
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import IconButton from "@/jetbrains/entrypoints/shared/common/IconButton.svelte";
  import { createNativeClip } from "@/jetbrains/src/audio/native-clip.ts";
  import { reportClipFailure } from "@/jetbrains/src/audio/audio-notices.ts";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { ACCESSIBLE_NAMES, TOOLTIPS } from "@ide-code-walkthrough/shared/chat";
  import type { ClipAudio } from "@ide-code-walkthrough/shared/page/clip-audio.ts";


  const PROGRESS_MS = 100;

  // The voice preview: plays the sample on the IDE's speakers, and tells how far it has got
  const { audio, onprogress, onrewind }: {
    audio: string;
    /** Makes the clip again when it holds only the sentence's end, such as after a change of voice midway. */
    onrewind?: (() => Promise<void>) | undefined;
    onprogress: (progress: {
      seconds: number;
      isEnded: boolean;
    }) => void;
  } = $props();

  // Only the buttons' handlers read them, so they are no state
  let clip: ClipAudio | undefined;
  let stopClip: (() => void) | undefined;
  let isPlaying = $state(false);

  /** Makes the clip and plays it from its start: a new speaker line holds nothing of an old one to play first. */
  function playAfresh(sound: string) {
    stopClip?.();
    const next = createNativeClip({
      clip: {
        audio: sound
      },
      onFailure: reportClipFailure
    });
    clip = next;
    next.addEventListener(ClipEventName.PLAY, () => (isPlaying = true));
    next.addEventListener(ClipEventName.PAUSE, () => (isPlaying = false));
    next.addEventListener(ClipEventName.ENDED, () => (isPlaying = false));
    const timer = setInterval(
      () =>
        onprogress({
          seconds: next.currentTime,
          isEnded: next.ended
        }),
      PROGRESS_MS
    );
    stopClip = () => {
      clearInterval(timer);
      next.dispose();
    };
    next.play().catch(() => undefined);
  }

  $effect(() => {
    playAfresh(audio);
    return () => stopClip?.();
  });

  async function toggle() {
    // A clip that has ended plays again from its start
    if (clip?.ended) {
      await rewind();
      return;
    }

    if (clip?.paused) {
      await clip.play().catch(() => undefined);
    } else {
      clip?.pause();
    }
  }

  // Plays the clip again from its start, whether it was playing, paused or done
  async function rewind() {
    if (onrewind !== undefined) {
      await onrewind();
      return;
    }

    playAfresh(audio);
  }
</script>

<IconButton icon={IdeIcon.RESTART} label={translate(TOOLTIPS.FROM_START)} onclick={rewind} tooltip={translate(TOOLTIPS.FROM_START)} />
<IconButton
  icon={isPlaying ? IdeIcon.PAUSE : IdeIcon.PLAY}
  label={translate(ACCESSIBLE_NAMES.PREVIEW)}
  onclick={toggle}
  tooltip={isPlaying ? translate(TOOLTIPS.PAUSE) : translate(TOOLTIPS.PLAY)}
/>
