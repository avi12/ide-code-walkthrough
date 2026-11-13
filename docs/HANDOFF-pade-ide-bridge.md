# Handoff: let the IDE type replies into a PADE agent session (IDE bridge)

> Local working doc for the PADE repo. Read `CLAUDE.md` (it imports `AGENTS.md`) first and follow it: full-word
> names, `is_` booleans, named conditions, enums over magic strings, zod at every trust boundary, a `Command` /
> `EventType` member plus protocol-map entry plus zod schema for every new IPC, `async` Tauri commands for anything
> touching files or pipes, `unsafe` forbidden in the main crate, `unwrap_used` denied, clippy pedantic, a separate
> module per concern, `ARCHITECTURE.md` + `docs/requirements.md` updated in the same change, digestible
> conventional commits.

## TL;DR

The **Code Walkthrough** JetBrains plugin (`avi/ide-code-walkthrough`) explains code in a chat panel and in the
editor. When the IDE was opened from PADE, the user wants to **reply from the IDE and have that reply continue the
PADE agent session** (Claude, Codex, Copilot, ...), typed into the live terminal exactly as if they had typed it.

PADE cannot be reached for that today: the PTY host serves exactly one client (`Greeting::Busy` for a second one,
`terminal/pty_host/protocol.rs:66`, `server.rs:335`), and nothing PADE hands the IDE names a session. So PADE adds a
small **IDE bridge**:

1. When PADE opens a project in an editor, it writes a **discovery file** for that project naming a pipe, a token
   and the agent session the user was on.
2. The app listens on that **named pipe** (`\\.\pipe\pade-ide-bridge-<random>`), NDJSON, one `submit` per connection.
3. A `submit` is routed to the window that owns the session, which types it with the existing
   `submitPastedPrompt` (bracketed paste, settle, separate Enter), and the result goes back on the pipe.

The plugin side is done and frozen to this document: `pade/PadeBridgeProtocol.kt`, `pade/PadeBridgeExchange.kt`,
`pade/PadeBridgeClient.kt`, `pade/PadeLinkDetector.kt`. Anything below marked **frozen** must match byte for byte.

## What PADE does today (verified 2026-11-10)

| Fact                                                                                                                                                                                                                                | Where                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| An editor is started with `cmd /C <launcher> <folder> [--line n file]`, nothing else: no extra env, no extra args                                                                                                                   | `workspace/ide.rs:1893` `spawn_launcher`, `:1913` `ide_open`, `:1940` `ide_open_file`                    |
| The spawn is detached and breaks out of PADE's job (`DETACHED_PROCESS`, `CREATE_NEW_PROCESS_GROUP`, `CREATE_BREAKAWAY_FROM_JOB`); `cmd` exits at once, so PADE is rarely a live ancestor of the IDE                                 | `util.rs:238` `spawn_detached`                                                                           |
| A JetBrains launcher hands the project to an already-running IDE and exits; that IDE never sees PADE's environment                                                                                                                  | (JetBrains launcher behaviour)                                                                           |
| On a cold start the IDE inherits PADE's own environment, which PADE extended with `WEBVIEW2_USER_DATA_FOLDER=%LOCALAPPDATA%\pade\webview2\<launch dir>-<digest>` (and `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` when it has switches) | `lib.rs:65`, `lib.rs:78`, `workspace.rs:424`                                                             |
| Every agent launch gets `PADE_CONVERSATION_ID`; an IDE started from inside an agent terminal inherits it                                                                                                                            | `agents/running_model.rs:56`                                                                             |
| The hook sink records each session in `%LOCALAPPDATA%\pade\agent-model\<PADE conversation id>.json` (`transcript`, `agentSession`, model, effort), kept 14 days                                                                     | `agents/running_model.rs:65`, `:79`, `:541` `SessionState`                                               |
| Claude and Copilot are pinned to PADE's conversation id (`--session-id` / `--resume=`); Codex and OpenCode report their own id as `agentSession`                                                                                    | `agents.rs:267`, `:464`; `running_model.rs:283`                                                          |
| Claude keeps transcripts in `~/.claude/projects/<encode_project(cwd)>/`                                                                                                                                                             | `util.rs:764` `encode_project`                                                                           |
| A window holds sessions of several projects; a session's `id` is re-keyed on restart, its `conversationId` is stable                                                                                                                | `ARCHITECTURE.md` "A window holds sessions from several projects", `src/lib/types.ts:871` `AgentSession` |
| Typing a whole prompt into an agent reliably is `submitPastedPrompt` (paste, settle 1.2 s, Enter re-sent until the agent is seen working)                                                                                           | `src/lib/agent/submit-prompt.ts`                                                                         |

Until the bridge ships, the plugin falls back to **resuming the same conversation headlessly** (`claude --resume
<id> -p ...`, `codex exec resume <id>`, ...) from the `agent-model` records above, but that answer appears only in the
IDE, not in PADE's terminal. The bridge is what makes the reply land in the live session.

## Module layout

New Rust module, one concern per file, wired from `lib.rs` only:

| File                                              | Owns                                                                                                                                                                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src-tauri/src/workspace/ide_bridge.rs`           | The module root: the managed `IdeBridge` state (listener handle, token, the published-project map), the Tauri commands `ide_bridge_publish`, `ide_bridge_withdraw`, `ide_bridge_answer`, startup sweep, exit cleanup |
| `src-tauri/src/workspace/ide_bridge/protocol.rs`  | The wire frames (serde enums below), `PROTOCOL_VERSION`, the size caps, line read/write (reuse the bounded-line reader shape of `terminal/pty_host/protocol.rs`)                                                     |
| `src-tauri/src/workspace/ide_bridge/discovery.rs` | The discovery file: folder, file name, `BridgeFile` struct, atomic write, read-compare-delete, sweep                                                                                                                 |
| `src-tauri/src/workspace/ide_bridge/server.rs`    | The pipe listener (reuse `terminal::pty_host::transport` `Listener` / `new_endpoint` - extract the shared parts rather than copy them), per-connection task, routing a submit to its window and awaiting the answer  |

Frontend:

| File                                                                                                                                      | Change                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/ipc/messaging.ts`                                                                                                                | `Command.ideBridgePublish = "ide_bridge_publish"`, `Command.ideBridgeWithdraw = "ide_bridge_withdraw"`, `Command.ideBridgeAnswer = "ide_bridge_answer"`, `EventType.ideBridgeSubmit = "ide-bridge://submit"`, their protocol-map entries and zod schemas (`IdeBridgeSubmit`, `IdeBridgeAnswerOutcome` as a `z.enum`) |
| `src/lib/ide/ide-bridge.svelte.ts` (new)                                                                                                  | Publishes the active agent session of a project before an editor opens and whenever that project's active agent session changes; withdraws it when the session ends; listens for `EventType.ideBridgeSubmit`, resolves the session, calls `submitPastedPrompt`, answers with `Command.ideBridgeAnswer`               |
| `src/lib/ide/IdeMenu.svelte`, `src/panels/picker/OpenInEditorButton.svelte`, every other `Command.ideOpen` / `Command.ideOpenFile` caller | `await publishIdeBridge(project)` from the new module before sending the open                                                                                                                                                                                                                                        |

**Reuse, do not re-create.** Every one of these already exists in PADE; the bridge calls it instead of a parallel copy:

| Need                                                                         | Existing home                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The data folder                                                              | `util::pade_data_directory()` (`util.rs:680`)                                                                                                                                                                                                        |
| The per-project file key                                                     | `terminal::pty_host::discovery::instance_key` (`discovery.rs:79`); move it to a shared spot (e.g. `util`) and have both callers use it                                                                                                               |
| Atomic JSON write                                                            | the temp-file-and-rename of `discovery::write_state` (`discovery.rs:114`); generalize it over `Serialize` rather than writing a second one                                                                                                           |
| Random pipe name, `first_pipe_instance`, `reject_remote_clients`, busy retry | `terminal::pty_host::transport` (`new_endpoint`, `Listener`, `connect`); give `new_endpoint` a name-prefix parameter instead of copying it                                                                                                           |
| Bounded NDJSON frame read/write                                              | `terminal::pty_host::protocol` (`read_frame` / `write_frame`, `MAXIMUM_FRAME_BYTES` pattern)                                                                                                                                                         |
| Same-folder comparison                                                       | `util::comparable_path` / `util::same_path` (`util.rs:300`)                                                                                                                                                                                          |
| Millisecond timestamps                                                       | `util::now_milliseconds`                                                                                                                                                                                                                             |
| Agent ids                                                                    | the `agents::ID_*` constants (`agents.rs:37`), never new literals                                                                                                                                                                                    |
| Typing into a session                                                        | `submitPastedPrompt` (`src/lib/agent/submit-prompt.ts`), which already goes through `Command.ptyWrite` -> `terminal::pty::write_input` (the one PTY input path with its size limit and window-ownership check). Do not add a second Rust-side writer |
| IPC                                                                          | `sendMessage(Command.x, ...)` / `onMessage(EventType.x, ...)` from `@/lib/ipc/messaging` with a zod schema per payload; no direct Tauri calls                                                                                                        |
| Live process check for the sweep                                             | extend `terminal/process_tree.rs` (it already walks the OS process table for task liveness) with an "is this pid a live PADE" query rather than a new process scan                                                                                   |

Docs: `ARCHITECTURE.md` (module map row for `workspace/ide_bridge`, a short "The IDE can reply into a session" prose
section with the sequence diagram below, and a **Load-bearing IPC contracts** bullet saying the discovery file and the
pipe protocol are consumed by the JetBrains plugin and frozen), `docs/requirements.md` (the requirement).

## Discovery file (frozen)

**Where:** `<pade_data_directory()>/ide-bridge/<instance_key(project)>.json`, i.e.
`%LOCALAPPDATA%\pade\ide-bridge\pade-4d9d378c35b94996.json` on Windows and `~/.pade/ide-bridge/...` elsewhere.
`instance_key` is the existing `terminal/pty_host/discovery.rs:79` function (move it to a shared place; do not copy
it). The plugin never derives the file name: it reads every `*.json` in the folder and matches on `projectRoot`, so
the name only has to be stable for PADE's own overwrite and cleanup.

**Shape** (camelCase, strict JSON, one object):

```json
{
  "protocolVersion": 1,
  "projectRoot": "C:\\repositories\\avi\\pade",
  "endpoint": "\\\\.\\pipe\\pade-ide-bridge-4d9d378c35b9499685d347f54efffcda",
  "token": "d5bf6f1358c4495695e08c8a451dd9db",
  "processId": 33200,
  "session": {
    "id": "session-1794300102495-3",
    "agent": "claude",
    "conversationId": "c71f16c2-a999-45a6-8b22-48e0ca0379a2"
  },
  "updatedAt": 1794300102495
}
```

| Field                    | Rule                                                                                                                                                                                                                              |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `protocolVersion`        | `1`. The plugin ignores a file with any other value                                                                                                                                                                               |
| `projectRoot`            | The project folder exactly as the editor was given it (`AgentSession.project`). The plugin compares it with its own project root using `util::comparable_path`'s rule (forward slashes, no trailing slash, lowercased on Windows) |
| `endpoint`               | `\\.\pipe\pade-ide-bridge-` + 32 lowercase hex (a `uuid::Uuid::new_v4().simple()`); a socket path elsewhere. The plugin refuses any other pipe name                                                                               |
| `token`                  | 32 lowercase hex, random per app process                                                                                                                                                                                          |
| `processId`              | `std::process::id()` of the PADE app that listens. The plugin treats a dead pid, or a live pid whose image is not `pade*.exe`, as a stale file                                                                                    |
| `session.id`             | The `AgentSession.id` the reply goes to                                                                                                                                                                                           |
| `session.agent`          | PADE's agent id (`agents.rs:37` `ID_*`: `claude`, `codex`, `copilot`, `opencode`, ...)                                                                                                                                            |
| `session.conversationId` | The id the agent itself resumes by: `AgentSession.conversationId` for Claude/Copilot, the reported `agentSession` for Codex/OpenCode, or `null` when unknown. The plugin uses it to resume headlessly once PADE is gone           |
| `updatedAt`              | Milliseconds since the epoch (`util::now_milliseconds`) of this write                                                                                                                                                             |

**Write** atomically (temporary file + rename, as `discovery.rs:114` `write_state`). The folder inherits the user
profile's ACL; never write the token anywhere else, never log it.

## Lifecycle

```mermaid
sequenceDiagram
  participant U as User
  participant F as PADE window (ide-bridge.svelte.ts)
  participant R as PADE app (workspace/ide_bridge)
  participant D as ide-bridge/<key>.json
  participant I as IDE plugin
  U->>F: Open in WebStorm
  F->>R: ide_bridge_publish(project, session)
  R->>R: start the listener once per app process
  R->>D: write (atomic)
  F->>R: ide_open(...)
  I->>D: read every file, match projectRoot, check processId
  U->>I: reply
  I->>R: hello(token) / submit(sessionId, text)
  R->>F: ide-bridge://submit
  F->>F: submitPastedPrompt(session, text)
  F->>R: ide_bridge_answer(requestId, delivered)
  R->>I: delivered
```

- **Publish** (`ide_bridge_publish { project, session: { id, agent, conversationId } }`, `async`): starts the listener
  on first use, records `session.id -> window label` (from the calling `WebviewWindow`), writes the file. Called by
  the frontend right before every `ideOpen` / `ideOpenFile` with the active agent session of that project in that
  window, and again whenever the active agent session of an already-published project changes (tab focus, a restart
  that re-keys `id`). A project with no agent session publishes nothing (and a stale file of ours is withdrawn).
- **Withdraw** (`ide_bridge_withdraw { project, sessionId }`): when the published session ends, publish the project's
  next live agent session if there is one, else delete the file - **only if** its `processId` is ours (another PADE
  process may have overwritten it since).
- **Exit**: on `RunEvent::Exit` (`lib.rs:302`) delete every file this process wrote.
- **Startup sweep**: delete files whose `processId` is not a live PADE process (a crash left them).
- A crashed PADE still leaves a file; that is fine: the plugin sees the dead pid and resumes `conversationId`
  headlessly instead.
- Opening an editor whose IDE is already running is the normal case, and that IDE never sees PADE's environment.
  That is why discovery is a file and not an inherited variable: the plugin can read it at any moment, also after the
  project was already open.

## Pipe protocol (handshake frozen; everything after it versioned)

Newline-delimited UTF-8 JSON, one object per line, `\n` terminated (the plugin tolerates `\r\n`). **One connection
carries one handshake and at most one submit**; PADE closes it after the answer.

Handshake (frozen across all versions):

```json
{"type":"hello","protocolVersion":1,"token":"d5bf..."}
{"type":"welcome","protocolVersion":1}
{"type":"versionMismatch","protocolVersion":2}
```

- A **wrong or missing token gets no answer**: PADE closes the connection (the plugin reports "PADE refused the bridge
  token"). Compare tokens in constant time.
- `versionMismatch` carries PADE's own version, then PADE closes.

Version 1 request and replies (`requestId` is the client's u64, echoed):

```json
{"type":"submit","requestId":1,"sessionId":"session-1794300102495-3","text":"why does this retry twice?\nsee line 40"}
{"type":"delivered","requestId":1}
{"type":"sessionGone","requestId":1}
{"type":"failed","requestId":1,"reason":"tooLarge"}
```

| Reply               | When                                                                                                                                                                                                                                                      |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `delivered`         | The text was pasted into the session's composer and Enter sent (`submitPastedPrompt` returned)                                                                                                                                                            |
| `sessionGone`       | No live session has that `id` (nor a session that re-keyed from it, see below), or its window is gone. The plugin then drops its PADE link                                                                                                                |
| `failed` + `reason` | `tooLarge` (text over the cap), `invalidText` (empty, or a forbidden control character), `notDelivered` (the window did not answer in time, or the write failed). The `reason` set is a closed `enum` on both sides; add a value only with a version bump |

Rust shapes, mirroring `terminal/pty_host/protocol.rs`:

```rust
#[derive(Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
enum Opening { Hello { protocol_version: u32, token: String } }

#[derive(Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
enum Greeting { Welcome { protocol_version: u32 }, VersionMismatch { protocol_version: u32 } }

#[derive(Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
enum Request { Submit { request_id: u64, session_id: String, text: String } }

#[derive(Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
enum Reply {
    Delivered { request_id: u64 },
    SessionGone { request_id: u64 },
    Failed { request_id: u64, reason: FailureReason },
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
enum FailureReason { TooLarge, InvalidText, NotDelivered }
```

**Limits** (constants in `protocol.rs`; the plugin enforces the same numbers before sending):

| Limit                   | Value                                                                                                                                                                                                                                                                 |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Longest line either way | 512 KiB (`MAXIMUM_LINE_BYTES`); a longer line closes the connection                                                                                                                                                                                                   |
| Longest `text`          | 64 KiB of UTF-8 (`MAXIMUM_TEXT_BYTES`) -> `tooLarge`                                                                                                                                                                                                                  |
| `text` characters       | No C0 control or DEL except `\n` and `\t` (so a reply can never close the bracketed paste with `ESC[201~` or type a key sequence) and not blank after trimming -> `invalidText`. The plugin already normalizes `\r\n` / `\r` to `\n`, strips other controls and trims |
| Handshake deadline      | 5 s from connect to `hello`, else close                                                                                                                                                                                                                               |
| Answer deadline         | 30 s from `submit` to the window's answer, else `failed notDelivered`. The plugin waits 40 s overall                                                                                                                                                                  |
| Concurrent connections  | 4; a fifth waits for a pipe instance (the plugin retries an unopenable pipe for 2 s, then treats the bridge as gone)                                                                                                                                                  |

## Delivering a submit inside PADE

1. `server.rs` validates the text, looks up `session_id` in the published map to get the window label, and emits
   `EventType.ideBridgeSubmit` (`ide-bridge://submit`) **to that window only** with
   `{ requestId: <server-side u64>, sessionId, text }`. It keeps a `tokio::sync::oneshot` per server-side request id.
2. `ide-bridge.svelte.ts` parses the payload with its zod schema, resolves the session (by `id`; when that `id` was
   re-keyed by a restart, by the `conversationId` it was published with), and calls
   `submitPastedPrompt({ id, text, wait })`. Submits to one session run one after another.
3. It answers `sendMessage(Command.ideBridgeAnswer, { requestId, outcome })` with `outcome` from
   `z.enum(["delivered", "sessionGone", "notDelivered"])`; `ide_bridge_answer` completes the oneshot and the server
   writes the reply.
4. The window does not focus or switch tabs; the session's own activity indicator is the feedback. Showing the text
   as a normal user turn is the agent's job, as for any typed prompt.

## Security

- The token is the only credential: 128 random bits per app process, written only into the discovery files under the
  user's own `%LOCALAPPDATA%`, never logged, never in an event payload or an error message.
- The pipe is created like the PTY host's (`terminal/pty_host/transport.rs`): random name,
  `first_pipe_instance(true)` so nobody can squat it first, `reject_remote_clients(true)`. The default pipe DACL
  gives other local accounts at most read access, and nothing is written before a valid `hello`. A tighter DACL would
  need `unsafe` (`create_with_security_attributes_raw`), so it belongs in a workspace member like `process-priority`
  if ever wanted; it is not needed for v1.
- Only sessions this process published are reachable; a submit can only type text (control characters refused), never
  spawn, kill, resize or read anything.

## Tests

- `protocol.rs`: frames round-trip to exactly the JSON above (this is the plugin contract, assert the strings),
  oversize line, `reason` names.
- `discovery.rs`: write then read, atomic rename, read-compare-delete keeps another process's file, sweep of a dead pid.
- `server.rs`: wrong token gets no answer, version mismatch, `sessionGone` for an unknown id, `tooLarge`,
  `invalidText` for `\u001b`, answer timeout -> `notDelivered` (inject the deadline).
- `ide-bridge.svelte.ts`: a submit for a re-keyed session reaches the new id; two submits to one session run in order.

## Out of scope / later

- A `focus` request (bring PADE's tab forward) and streaming the agent's answer back to the IDE.
- Choosing among several agent sessions of one project from the IDE: v1 targets the one PADE published.
