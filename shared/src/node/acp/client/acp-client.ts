import type { StreamSignal } from "@/shared/src/agent/run/run-transcript.ts";
import { StreamSignalKind } from "@/shared/src/agent/run/run-transcript.ts";
import { brand } from "@/shared/src/brand.ts";
import type { ModelId, SessionId } from "@/shared/src/model.ts";
import { AcpMethod } from "@/shared/src/node/acp/wire/acp-message.ts";
import type { AcpMessage, AcpMessageKind } from "@/shared/src/node/acp/wire/acp-message.ts";
import {
  AcpOutcomeKind,
  AcpStopReason,
  exitedOutcome,
  failureOutcome
} from "@/shared/src/node/acp/wire/acp-outcome.ts";
import type { AcpOutcome } from "@/shared/src/node/acp/wire/acp-outcome.ts";
import { EXITED, openAcpChannel } from "@/shared/src/node/acp/wire/acp-rpc.ts";
import type { AcpChannel, Waited } from "@/shared/src/node/acp/wire/acp-rpc.ts";
import { modelRequest } from "@/shared/src/node/acp/wire/session-model-choice.ts";
import type { JsonObject } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { acpResultSchema } from "@/shared/src/walkthrough/contracts/acp.ts";

import { sessionUpdateParamsSchema } from "./acp-client-schemas.ts";
import type { AcpFileReader } from "./acp-files.ts";
import { replyTo, signalsOfUpdate } from "./acp-incoming.ts";

export { AcpFailureReason, AcpOutcomeKind, AcpStopReason } from "@/shared/src/node/acp/wire/acp-outcome.ts";
export type { AcpOutcome } from "@/shared/src/node/acp/wire/acp-outcome.ts";

const PROTOCOL_VERSION = 1;

type Failed = Exclude<Waited, { readonly ok: true }>;

/**
 * The client half of the Agent Client Protocol over one agent's stdin and stdout (newline-delimited JSON-RPC).
 * One client is one conversation: it starts the session on the first prompt and keeps it for the next ones. It is
 * read-only: it serves `fs/read_text_file` inside the project, refuses writes, and never grants a permission that
 * is not for reading or searching.
 */
export class AcpClient {
  private readonly channel: AcpChannel;
  private initialized: ReturnType<AcpChannel["request"]> | undefined;
  private isLoadSupported = false;
  private authMethods: readonly string[] = [];
  private sessionId: SessionId | undefined;
  private isPrompting = false;
  /** What the agent said of the session when it opened it, and the model it was last switched to. */
  private description: JsonObject = {};
  private model: ModelId | undefined;
  private onSignal: (signal: StreamSignal) => void = () => undefined;

  constructor(
    private readonly connection: {
      readonly input: NodeJS.ReadableStream;
      readonly output: NodeJS.WritableStream;
      readonly files: AcpFileReader;
      readonly projectRoot: string;
    }
  ) {
    this.channel = openAcpChannel({
      input: connection.input,
      output: connection.output,
      onNotification: notification => this.notified(notification),
      onRequest: ({ method, params }) =>
        replyTo({
          method,
          params,
          files: connection.files
        })
    });
  }

  /** The session this conversation runs in, once it has started. */
  get session() {
    return this.sessionId;
  }

  /** Runs one prompt to its end; `resumeSessionId` is tried only on the first prompt and only if the agent can load. */
  async prompt({
    text,
    resumeSessionId,
    model,
    onSignal
  }: {
    text: string;
    resumeSessionId: SessionId | undefined;
    /** The model to answer with; absent leaves the choice to the agent. */
    model?: ModelId | undefined;
    onSignal: (signal: StreamSignal) => void;
  }) {
    const session = await this.start(resumeSessionId);
    if (typeof session !== "string") {
      return session;
    }

    const refused = await this.useModel({
      sessionId: session,
      model
    });
    if (refused !== undefined) {
      return refused;
    }

    this.onSignal = onSignal;
    onSignal({
      kind: StreamSignalKind.SESSION,
      id: session
    });
    this.isPrompting = true;
    const waited = await this.channel.request({
      method: AcpMethod.SESSION_PROMPT,
      params: {
        sessionId: session,
        prompt: [
          {
            type: "text",
            text
          }
        ]
      }
    });
    this.isPrompting = false;
    this.onSignal = () => undefined;

    if (waited.ok !== true) {
      return this.failure(waited);
    }

    return {
      kind: AcpOutcomeKind.COMPLETED,
      stopReason: acpResultSchema.parse(waited.result).stopReason ?? AcpStopReason.END_TURN
    } satisfies AcpOutcome;
  }

  private async useModel({ sessionId, model }: { sessionId: SessionId; model: ModelId | undefined }) {
    if (model === undefined || model === this.model) {
      return undefined;
    }

    const waited = await this.channel.request(
      modelRequest({
        session: this.description,
        sessionId,
        model
      })
    );
    if (waited.ok !== true) {
      return this.failure(waited);
    }

    this.model = model;
    return undefined;
  }

  /** Asks the agent to stop the running prompt; it answers the prompt with the stop reason `cancelled`. */
  cancel() {
    if (this.sessionId === undefined || !this.isPrompting) {
      return;
    }

    this.channel.notify({
      method: AcpMethod.SESSION_CANCEL,
      params: {
        sessionId: this.sessionId
      }
    });
  }

  /** What the agent says of a session it opens, such as the model it is on; undefined when it opens none. */
  async describeSession() {
    const initialized = await this.initialize();
    if (initialized.ok !== true) {
      return undefined;
    }

    const created = await this.openSession();
    return created.ok === true ? created.result : undefined;
  }

  private openSession() {
    return this.channel.request({
      method: AcpMethod.SESSION_NEW,
      params: this.sessionParams()
    });
  }

  private sessionParams() {
    return {
      cwd: this.connection.projectRoot,
      mcpServers: []
    };
  }

  /** The session to prompt in, opened unless there is one, or why there is none. */
  private async start(resumeSessionId: SessionId | undefined) {
    const initialized = await this.initialize();
    if (initialized.ok !== true) {
      return this.failure(initialized);
    }

    if (this.sessionId !== undefined) {
      return this.sessionId;
    }

    if (resumeSessionId !== undefined && this.isLoadSupported) {
      const loaded = await this.channel.request({
        method: AcpMethod.SESSION_LOAD,
        params: {
          sessionId: resumeSessionId,
          ...this.sessionParams()
        }
      });
      if (loaded.ok === EXITED) {
        return this.failure(loaded);
      }

      if (loaded.ok) {
        this.sessionId = resumeSessionId;
        this.description = loaded.result;
        return resumeSessionId;
      }
    }

    const created = await this.openSession();
    if (created.ok !== true) {
      return this.failure(created);
    }

    const id = acpResultSchema.parse(created.result).sessionId;
    if (id === undefined) {
      return this.failure({
        ok: false,
        code: 0,
        message: "The agent started no session"
      });
    }

    this.sessionId = brand<SessionId>(id);
    this.description = created.result;
    return this.sessionId;
  }

  private initialize() {
    this.initialized ??= this.channel
      .request({
        method: AcpMethod.INITIALIZE,
        params: {
          protocolVersion: PROTOCOL_VERSION,
          clientCapabilities: {
            fs: {
              readTextFile: true,
              writeTextFile: false
            },
            terminal: false
          },
          clientInfo: {
            name: "ide-code-walkthrough",
            title: "Code Walkthrough",
            version: "0.1.0"
          }
        }
      })
      .then(waited => {
        if (waited.ok === true) {
          this.learn(waited.result);
        }

        return waited;
      });
    return this.initialized;
  }

  private learn(result: JsonObject) {
    const { agentCapabilities, authMethods = [] } = acpResultSchema.parse(result);
    this.isLoadSupported = agentCapabilities?.loadSession === true;
    this.authMethods = authMethods.map(method => method.name ?? method.id);
  }

  /** Only while a prompt runs: `session/load` replays the old chat as updates, which must not become the answer. */
  private notified({ method, params }: Extract<AcpMessage, { kind: typeof AcpMessageKind.NOTIFICATION }>) {
    const { update } = sessionUpdateParamsSchema.parse(params);
    const isLive = method === AcpMethod.SESSION_UPDATE && this.isPrompting;
    if (!isLive || update === undefined) {
      return;
    }

    for (const signal of signalsOfUpdate(update)) {
      this.onSignal(signal);
    }
  }

  private failure(failed: Failed) {
    return failed.ok === EXITED
      ? exitedOutcome()
      : failureOutcome({
          code: failed.code,
          message: failed.message,
          authMethods: this.authMethods
        });
  }
}
