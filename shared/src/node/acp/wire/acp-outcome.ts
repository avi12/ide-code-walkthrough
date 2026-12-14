// How a prompt to an ACP agent can end, and the wording of its failures.

/** JSON-RPC's "request rejected", which agents also answer with when they want a sign-in. */
export const REQUEST_REJECTED = -32_000;

export const AcpStopReason = {
  END_TURN: "end_turn",
  MAX_TOKENS: "max_tokens",
  MAX_TURN_REQUESTS: "max_turn_requests",
  REFUSAL: "refusal",
  CANCELLED: "cancelled"
} as const;

export type AcpStopReason = (typeof AcpStopReason)[keyof typeof AcpStopReason];

export const AcpFailureReason = {
  AUTH_REQUIRED: "auth-required",
  AGENT_EXITED: "agent-exited",
  AGENT_ERROR: "agent-error"
} as const;

export type AcpFailureReason = (typeof AcpFailureReason)[keyof typeof AcpFailureReason];

export const AcpOutcomeKind = {
  COMPLETED: "completed",
  FAILED: "failed"
} as const;

export type AcpOutcome =
  | {
      readonly kind: typeof AcpOutcomeKind.COMPLETED;
      readonly stopReason: AcpStopReason;
    }
  | {
      readonly kind: typeof AcpOutcomeKind.FAILED;
      readonly reason: AcpFailureReason;
      readonly message: string;
    };

export type AcpFailure = Extract<AcpOutcome, { readonly kind: typeof AcpOutcomeKind.FAILED }>;

/** The outcome of a wait that the agent's process did not live through. */
export function exitedOutcome() {
  return {
    kind: AcpOutcomeKind.FAILED,
    reason: AcpFailureReason.AGENT_EXITED,
    message: "The agent exited before it finished"
  } satisfies AcpFailure;
}

/** The outcome of an error the agent answered with; a sign-in problem names the ways the agent offers. */
export function failureOutcome({
  code,
  message,
  authMethods
}: {
  code: number;
  message: string;
  authMethods: readonly string[];
}) {
  const isAuthFailure = code === REQUEST_REJECTED || /auth/i.test(message);
  if (isAuthFailure) {
    const methods = authMethods.length === 0 ? "" : ` (${authMethods.join(", ")})`;
    return {
      kind: AcpOutcomeKind.FAILED,
      reason: AcpFailureReason.AUTH_REQUIRED,
      message: `The agent needs you to sign in${methods}; sign in with the agent's own tool, then ask again`
    } satisfies AcpFailure;
  }

  return {
    kind: AcpOutcomeKind.FAILED,
    reason: AcpFailureReason.AGENT_ERROR,
    message: message === "" ? `The agent reported error ${code}` : message
  } satisfies AcpFailure;
}
