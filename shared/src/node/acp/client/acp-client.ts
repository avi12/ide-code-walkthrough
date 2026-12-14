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
import type { AcpFailure, AcpOutcome } from "@/shared/src/node/acp/wire/acp-outcome.ts";
import { EXITED, openAcpChannel } from "@/shared/src/node/acp/wire/acp-rpc.ts";
import type { AcpChannel } from "@/shared/src/node/acp/wire/acp-rpc.ts";
import { modelRequest } from "@/shared/src/node/acp/wire/session-model-choice.ts";
import type { JsonObject } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { acpResultSchema } from "@/shared/src/walkthrough/contracts/acp.ts";

import { sessionUpdateParamsSchema } from "./acp-client-schemas.ts";
import type { AcpFileReader } from "./acp-files.ts";
import { replyTo, signalOfUpdate } from "./acp-incoming.ts";

export { AcpFailureReason, AcpOutcomeKind, AcpStopReason } from "@/shared/src/node/acp/wire/acp-outcome.ts";
export type { AcpOutcome } from "@/shared/src/node/acp/wire/acp-outcome.ts";

const PROTOCOL_VERSION = 1;

export interface AcpClientInfo {
  readonly name: string;
  readonly title: string;
  readonly version: string;
}

const AcpStartKind = {
  STARTED: "started",
  FAILED: "failed"
} as const;

type Started =
  | {
      readonly kind: typeof AcpStartKind.STARTED;
      readonly sessionId: SessionId;
    }
  | AcpFailure;

function started(sessionId: SessionId) {
  return {
    kind: AcpStartKind.STARTED,
    sessionId
  } satisfies Started;
}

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
      readonly clientInfo: AcpClientInfo;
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
    const started = await this.start(resumeSessionId);
    if (started.kind === AcpOutcomeKind.FAILED) {
      return started;
    }

    const refused = await this.useModel({
      sessionId: started.sessionId,
      model
    });
    if (refused !== undefined) {
      return refused;
    }

    this.onSignal = onSignal;
    onSignal({
      kind: StreamSignalKind.SESSION,
      id: started.sessionId
    });
    this.isPrompting = true;
    const waited = await this.channel.request({
      method: AcpMethod.SESSION_PROMPT,
      params: {
        sessionId: started.sessionId,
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

    if (waited.ok === EXITED) {
      return exitedOutcome();
    }

    if (!waited.ok) {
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
    if (waited.ok === EXITED) {
      return exitedOutcome();
    }

    if (!waited.ok) {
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

    const created = await this.channel.request({
      method: AcpMethod.SESSION_NEW,
      params: {
        cwd: this.connection.projectRoot,
        mcpServers: []
      }
    });
    return created.ok === true ? created.result : undefined;
  }

  private async start(resumeSessionId: SessionId | undefined) {
    const initialized = await this.initialize();
    if (initialized.ok === EXITED) {
      return exitedOutcome();
    }

    if (!initialized.ok) {
      return this.failure(initialized);
    }

    if (this.sessionId !== undefined) {
      return started(this.sessionId);
    }

    const params = {
      cwd: this.connection.projectRoot,
      mcpServers: []
    };
    if (resumeSessionId !== undefined && this.isLoadSupported) {
      const loaded = await this.channel.request({
        method: AcpMethod.SESSION_LOAD,
        params: {
          sessionId: resumeSessionId,
          ...params
        }
      });
      if (loaded.ok === EXITED) {
        return exitedOutcome();
      }

      if (loaded.ok) {
        this.sessionId = resumeSessionId;
        this.description = loaded.result;
        return started(resumeSessionId);
      }
    }

    const created = await this.channel.request({
      method: AcpMethod.SESSION_NEW,
      params
    });
    if (created.ok === EXITED) {
      return exitedOutcome();
    }

    if (!created.ok) {
      return this.failure(created);
    }

    const id = acpResultSchema.parse(created.result).sessionId;
    if (id === undefined) {
      return this.failure({
        code: 0,
        message: "The agent started no session"
      });
    }

    this.sessionId = brand<SessionId>(id);
    this.description = created.result;
    return started(this.sessionId);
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
            ...this.connection.clientInfo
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

    const signal = signalOfUpdate(update);
    if (signal !== undefined) {
      this.onSignal(signal);
    }
  }

  private failure({ code, message }: { code: number; message: string }) {
    return failureOutcome({
      code,
      message,
      authMethods: this.authMethods
    });
  }
}
