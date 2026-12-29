# Native audio

Narration, spoken answers and the voice preview play through each IDE's own audio, never through a hidden web page.

## JetBrains (`jetbrains/`)

```text
shared/src/audio          decodeMp3 -> mono PcmClip, encodeWav, sliceFrom (one decoder for every host)
intellij-svelte/audio     AudioPlayer / AudioOutput / AudioInput over Java Sound in the Kotlin host (PCM only)
jetbrains/src/audio       NativeClip (decode + AudioPlayer), AnswerPlayback, notices
vscode/utils/page         NarrationPlayer, StepSession take a ClipHost
```

- The Svelte components run in Node, so the step card holds a `StepSession` itself (the class the VS Code page runs)
  with `nativeClipHost`: the MP3 the voice service answers is decoded to PCM in Node and `AudioPlayer` plays it.
  `currentWord`, `isPlaying` and `isLoaded` come from the player's position, as they do from an `Audio` element.
- The chat holds an `AnswerPlayback` for the answers read aloud.
- A failure to play is shown as an IDE balloon, worded in `shared/src/i18n/_locales/*/messages.json` (`audio_play_failed`).
- No web page is left in the plugin (the diagram is drawn natively too): `jetbrains/webview/`, the page build and the
  JCEF dependency are gone.

Not exercised without a sound card: playback through Java Sound. The pure parts (decoding, the clock,
the word highlighting over a fake player, the failure paths) are unit tested in `jetbrains/test/` and
`shared/src/audio/`.

## VS Code (`vscode/`) and the Visual Studio host

VS Code has no Swing and its extension host has no Web Audio, so there "native" means the extension host plays through
`clip-player`, our own small Rust program (`shared/playback`), or through the operating system's own tools where a build
does not carry it (`shared/src/host/os-audio/`); the pages play and record nothing
(`media-src 'none'`, no `getUserMedia`, no `AudioContext`).

```text
host   HostClipPlayback  decodes the MP3 (shared/src/audio), holds ONE clip ("step" or "answer-<turn>"), reports
                          { clip, isPlaying, isEnded, positionMs } as `clipState` on change and every 100 ms
       OsPlayer          WAV in a temp file -> clip-player | PowerShell SoundPlayer | afplay | paplay | aplay |
                          ffplay; position = wall clock since the player started (none of them reports one); pause
                          kills the player, play/seek start it on `sliceFrom` the position; one that fails hands
                          the rest of the clip to the next
       OsRecorder        arecord | parecord (Linux), sox `rec` | ffmpeg avfoundation (macOS), a PowerShell winmm
                          helper (Windows) -> 16 kHz raw PCM on stdout -> 100 ms chunks (not wired to anything yet)
page   RemoteClipHost    the step card's ClipHost: asks (clipPlay / clipPause / clipSeek / clipStop), mirrors clipState,
                          so NarrationPlayer's word highlighting follows the host's position unchanged
```

- The speakers are chosen with `Choose Audio Output` (`codeWalkthrough.narration.outputDevice`, a device's name; empty for
  the system's default). `clip-player --list` names the devices and `--device <name>` plays on one, or on the default while
  it is not connected; a choice made while a clip plays moves it there. The system's own tools only know the default.
- A missing tool is a typed `unavailable` result naming what to install (`audio_player_missing`, `audio_recorder_missing`),
  shown as a VS Code warning.
- Voice typing stays the system's own dictation (the `hint_voice_typing` notice): VS Code Speech (`ms-vscode.vscode-speech`)
  offers commands (dictate in the editor, voice chat) but its speech API is proposed, so an extension can neither
  receive its transcript nor its audio, and it cannot type into a webview's text box.
- Not exercised without a sound card or the tools: real playback, the Windows recorder helper, the start-up latency
  estimates of the system's tools (`system/commands.ts`). Narration needs nothing extra on Windows.
- The Visual Studio host (`visualstudio/host`) reuses the VS Code pages, so it passes the same `createOsAudio` port and its
  pages ask it to play, as in VS Code.
- The decoder (`mpg123-decoder`) is read through both of its exports on purpose (see `shared/src/audio/decode-mp3.ts`):
  bun's bundler, which compiles the Visual Studio host, drops the worker class otherwise.
