import type { StreamSignal } from "@/shared/src/agent/run-transcript.ts";
import { sessionId } from "@/shared/src/walkthrough/brands.ts";

import type { JsonObject } from "./json-lines.ts";
import { booleanOf, childOf, listOf, numberOf, objectOrUndefined, stringOf } from "./json-lines.ts";
import type { StreamParser } from "./stream-parser.ts";
import type { ToolActivity, ToolVocabulary } from "./tool-activity.ts";
import { toolUse } from "./tool-activity.ts";

const EMPTY: JsonObject = {};

/** The session signal when the member `name` holds an id. */
function sessionSignal({ json, name }: { json: JsonObject; name: string }) {
  const id = sessionId(
    stringOf({
      json,
      name
    })
  );
  return (
    id === undefined
      ? []
      : [
          {
            kind: "session",
            id
          }
        ]
  ) satisfies readonly StreamSignal[];
}

function warningOf(message: string | undefined) {
  return (
    message === undefined
      ? []
      : [
          {
            kind: "warning",
            message
          }
        ]
  ) satisfies readonly StreamSignal[];
}

const CLAUDE_TOOLS: ToolVocabulary = {
  Read: toolUse({
    action: "read",
    targetNames: ["file_path"]
  }),
  Grep: toolUse({
    action: "search",
    targetNames: ["pattern"]
  }),
  Glob: toolUse({
    action: "list",
    targetNames: ["pattern"]
  }),
  LS: toolUse({
    action: "list",
    targetNames: ["path"]
  })
};

/** `claude -p --output-format stream-json --verbose --include-partial-messages`. */
export function createClaudeParser(activity: ToolActivity) {
  let hasStreamedText = false;

  function textBlock(text: string) {
    if (hasStreamedText) {
      hasStreamedText = false;
      return { kind: "block-end" } satisfies StreamSignal;
    }

    return {
      kind: "text-block",
      text
    } satisfies StreamSignal;
  }

  function streamEvent(json: JsonObject) {
    const delta = childOf({
      json:
        childOf({
          json,
          name: "event"
        }) ?? EMPTY,
      name: "delta"
    });
    if (delta === undefined) {
      return [] satisfies readonly StreamSignal[];
    }

    const text = stringOf({
      json: delta,
      name: "text"
    });
    if (
      stringOf({
        json: delta,
        name: "type"
      }) !== "text_delta" ||
      text === undefined
    ) {
      return [] satisfies readonly StreamSignal[];
    }

    hasStreamedText = true;
    return [
      {
        kind: "text-delta",
        text
      }
    ] satisfies readonly StreamSignal[];
  }

  function assistant(json: JsonObject) {
    return listOf({
      json:
        childOf({
          json,
          name: "message"
        }) ?? EMPTY,
      name: "content"
    }).flatMap<StreamSignal>(block => {
      switch (
        stringOf({
          json: block,
          name: "type"
        })
      ) {
        case "text":
          return [
            textBlock(
              stringOf({
                json: block,
                name: "text"
              }) ?? ""
            )
          ] satisfies readonly StreamSignal[];
        case "tool_use":
          return activity.toolCall({
            tool:
              stringOf({
                json: block,
                name: "name"
              }) ?? "",
            input: childOf({
              json: block,
              name: "input"
            }),
            vocabulary: CLAUDE_TOOLS
          });
        default:
          return [] satisfies readonly StreamSignal[];
      }
    });
  }

  function result(json: JsonObject) {
    const isError =
      booleanOf({
        json,
        name: "is_error"
      }) === true ||
      stringOf({
        json,
        name: "subtype"
      }) !== "success";
    const text = stringOf({
      json,
      name: "result"
    });
    const outcome: StreamSignal = isError
      ? {
          kind: "failure",
          message:
            nonBlank(text) ??
            stringOf({
              json,
              name: "subtype"
            }) ??
            "Claude Code reported an error"
        }
      : {
          kind: "result",
          text
        };
    return [
      ...sessionSignal({
        json,
        name: "session_id"
      }),
      outcome
    ] satisfies readonly StreamSignal[];
  }

  return {
    parse(line) {
      const json = objectOrUndefined(line);
      if (
        json === undefined ||
        stringOf({
          json,
          name: "parent_tool_use_id"
        }) !== undefined
      ) {
        return [];
      }

      switch (
        stringOf({
          json,
          name: "type"
        })
      ) {
        case "system":
          return stringOf({
            json,
            name: "subtype"
          }) === "init"
            ? sessionSignal({
                json,
                name: "session_id"
              })
            : [];
        case "stream_event":
          return streamEvent(json);
        case "assistant":
          return assistant(json);
        case "result":
          return result(json);
        default:
          return [];
      }
    }
  } satisfies StreamParser;
}

function nonBlank(text: string | undefined) {
  const hasText = text !== undefined && text.trim().length > 0;
  return hasText ? text : undefined;
}

const SHELL_WRAPPER = /\s-(?:Command|lc|c)\s+([\s\S]+)$/;

/** `"C:\…\pwsh.exe" -Command 'Get-Content x'` or `/bin/zsh -lc 'rg x'` becomes the command the agent meant. */
export function innerCommand(command: string) {
  const inner = SHELL_WRAPPER.exec(command)?.[1]?.trim();
  if (inner === undefined) {
    return command;
  }

  const first = inner.charAt(0);
  const isQuoted = inner.length >= 2 && inner.endsWith(first) && (first === "'" || first === '"');
  return isQuoted ? inner.slice(1, -1) : inner;
}

/** `codex exec --json` (and `codex exec resume --json`). */
export function createCodexParser(activity: ToolActivity) {
  function started(item: JsonObject) {
    const progress = (() => {
      switch (
        stringOf({
          json: item,
          name: "type"
        })
      ) {
        case "command_execution": {
          const command = stringOf({
            json: item,
            name: "command"
          });
          return command === undefined ? undefined : activity.running(innerCommand(command));
        }
        case "mcp_tool_call": {
          const tool = stringOf({
            json: item,
            name: "tool"
          });
          return tool === undefined ? undefined : activity.using(tool);
        }
        case "web_search":
          return activity.searching(
            stringOf({
              json: item,
              name: "query"
            })
          );
        default:
          return undefined;
      }
    })();
    return (
      progress === undefined
        ? []
        : [
            {
              kind: "progress",
              text: progress
            }
          ]
    ) satisfies readonly StreamSignal[];
  }

  function completed(item: JsonObject) {
    const text = stringOf({
      json: item,
      name: "text"
    });
    return (
      stringOf({
        json: item,
        name: "type"
      }) === "agent_message" && text !== undefined
        ? [
            {
              kind: "text-block",
              text
            }
          ]
        : []
    ) satisfies readonly StreamSignal[];
  }

  return {
    parse(line) {
      const json = objectOrUndefined(line);
      if (json === undefined) {
        return [];
      }

      const item = childOf({
        json,
        name: "item"
      });
      switch (
        stringOf({
          json,
          name: "type"
        })
      ) {
        case "thread.started":
          return sessionSignal({
            json,
            name: "thread_id"
          });
        case "item.started":
          return item === undefined ? [] : started(item);
        case "item.completed":
          return item === undefined ? [] : completed(item);
        case "turn.completed":
          return [
            {
              kind: "result",
              text: undefined
            }
          ];
        case "turn.failed":
          return [
            {
              kind: "failure",
              message:
                stringOf({
                  json:
                    childOf({
                      json,
                      name: "error"
                    }) ?? EMPTY,
                  name: "message"
                }) ?? "Codex turn failed"
            }
          ];
        case "error":
          return warningOf(
            stringOf({
              json,
              name: "message"
            })
          );
        default:
          return [];
      }
    }
  } satisfies StreamParser;
}

const OPENCODE_TOOLS: ToolVocabulary = {
  read: toolUse({
    action: "read",
    targetNames: ["filePath"]
  }),
  grep: toolUse({
    action: "search",
    targetNames: ["pattern"]
  }),
  glob: toolUse({
    action: "list",
    targetNames: ["pattern"]
  }),
  list: toolUse({
    action: "list",
    targetNames: ["path"]
  }),
  bash: toolUse({
    action: "run",
    targetNames: ["command"]
  })
};

/** `opencode run --format json`; there is no final result line, the process exit ends the run. */
export function createOpencodeParser(activity: ToolActivity) {
  function errorMessage(json: JsonObject) {
    const error = childOf({
      json,
      name: "error"
    });
    if (error === undefined) {
      return "opencode reported an error";
    }

    return (
      stringOf({
        json:
          childOf({
            json: error,
            name: "data"
          }) ?? EMPTY,
        name: "message"
      }) ??
      stringOf({
        json: error,
        name: "name"
      }) ??
      "opencode reported an error"
    );
  }

  return {
    parse(line) {
      const json = objectOrUndefined(line);
      if (json === undefined) {
        return [];
      }

      const part =
        childOf({
          json,
          name: "part"
        }) ?? EMPTY;
      const signals = (() => {
        switch (
          stringOf({
            json,
            name: "type"
          })
        ) {
          case "tool_use":
            return activity.toolCall({
              tool:
                stringOf({
                  json: part,
                  name: "tool"
                }) ?? "",
              input: childOf({
                json:
                  childOf({
                    json: part,
                    name: "state"
                  }) ?? EMPTY,
                name: "input"
              }),
              vocabulary: OPENCODE_TOOLS
            });
          case "text": {
            const text = stringOf({
              json: part,
              name: "text"
            });
            return (
              text === undefined
                ? []
                : [
                    {
                      kind: "text-block",
                      text
                    }
                  ]
            ) satisfies readonly StreamSignal[];
          }
          case "error":
            return [
              {
                kind: "failure",
                message: errorMessage(json)
              }
            ] satisfies readonly StreamSignal[];
          default:
            return [] satisfies readonly StreamSignal[];
        }
      })();
      return [
        ...sessionSignal({
          json,
          name: "sessionID"
        }),
        ...signals
      ];
    }
  } satisfies StreamParser;
}

const COPILOT_TOOLS: ToolVocabulary = {
  view: toolUse({
    action: "read",
    targetNames: ["path"]
  }),
  grep: toolUse({
    action: "search",
    targetNames: ["pattern"]
  }),
  glob: toolUse({
    action: "list",
    targetNames: ["pattern"]
  }),
  powershell: toolUse({
    action: "run",
    targetNames: ["command"]
  }),
  bash: toolUse({
    action: "run",
    targetNames: ["command"]
  })
};

/** `copilot --output-format json`; the session id arrives only on the closing `result` line. */
export function createCopilotParser(activity: ToolActivity) {
  const streamedMessages = new Set<string>();

  function delta(data: JsonObject) {
    const text = stringOf({
      json: data,
      name: "deltaContent"
    });
    if (text === undefined) {
      return [] satisfies readonly StreamSignal[];
    }

    const messageId = stringOf({
      json: data,
      name: "messageId"
    });
    if (messageId !== undefined) {
      streamedMessages.add(messageId);
    }

    return [
      {
        kind: "text-delta",
        text
      }
    ] satisfies readonly StreamSignal[];
  }

  function message(data: JsonObject) {
    const messageId = stringOf({
      json: data,
      name: "messageId"
    });
    const isAlreadyStreamed = messageId !== undefined && streamedMessages.has(messageId);
    if (isAlreadyStreamed) {
      return [{ kind: "block-end" }] satisfies readonly StreamSignal[];
    }

    const content =
      stringOf({
        json: data,
        name: "content"
      }) ?? "";
    return (
      content.trim().length === 0
        ? []
        : [
            {
              kind: "text-block",
              text: content
            }
          ]
    ) satisfies readonly StreamSignal[];
  }

  function result(json: JsonObject) {
    const exitCode = Math.trunc(
      numberOf({
        json,
        name: "exitCode"
      }) ?? 0
    );
    const outcome: readonly StreamSignal[] =
      exitCode === 0
        ? [
            {
              kind: "result",
              text: undefined
            }
          ]
        : [];
    return [
      ...sessionSignal({
        json,
        name: "sessionId"
      }),
      ...outcome
    ] satisfies readonly StreamSignal[];
  }

  return {
    parse(line) {
      const json = objectOrUndefined(line);
      if (json === undefined) {
        return [];
      }

      const data =
        childOf({
          json,
          name: "data"
        }) ?? EMPTY;
      switch (
        stringOf({
          json,
          name: "type"
        })
      ) {
        case "assistant.message_delta":
          return delta(data);
        case "assistant.message":
          return message(data);
        case "tool.execution_start":
          return activity.toolCall({
            tool:
              stringOf({
                json: data,
                name: "toolName"
              }) ?? "",
            input: childOf({
              json: data,
              name: "arguments"
            }),
            vocabulary: COPILOT_TOOLS
          });
        case "session.error":
          return warningOf(
            stringOf({
              json: data,
              name: "message"
            })
          );
        case "result":
          return result(json);
        default:
          return [];
      }
    }
  } satisfies StreamParser;
}

const GEMINI_TOOLS: ToolVocabulary = {
  read_file: toolUse({
    action: "read",
    targetNames: ["file_path", "absolute_path"]
  }),
  read_many_files: toolUse({
    action: "read",
    targetNames: []
  }),
  search_file_content: toolUse({
    action: "search",
    targetNames: ["pattern"]
  }),
  grep_search: toolUse({
    action: "search",
    targetNames: ["pattern"]
  }),
  grep: toolUse({
    action: "search",
    targetNames: ["pattern"]
  }),
  glob: toolUse({
    action: "list",
    targetNames: ["pattern"]
  }),
  list_directory: toolUse({
    action: "list",
    targetNames: ["dir_path", "path"]
  }),
  ls: toolUse({
    action: "list",
    targetNames: ["dir_path", "path"]
  })
};

/** `gemini --output-format stream-json` (init, message, tool_use, tool_result, error, result). */
export function createGeminiParser(activity: ToolActivity) {
  function message(json: JsonObject) {
    const content = stringOf({
      json,
      name: "content"
    });
    if (
      stringOf({
        json,
        name: "role"
      }) !== "assistant" ||
      content === undefined
    ) {
      return [] satisfies readonly StreamSignal[];
    }

    return (
      booleanOf({
        json,
        name: "delta"
      }) === true
        ? [
            {
              kind: "text-delta",
              text: content
            }
          ]
        : [
            {
              kind: "text-block",
              text: content
            }
          ]
    ) satisfies readonly StreamSignal[];
  }

  function result(json: JsonObject) {
    if (
      stringOf({
        json,
        name: "status"
      }) === "success"
    ) {
      return [
        {
          kind: "result",
          text: undefined
        }
      ] satisfies readonly StreamSignal[];
    }

    const message =
      stringOf({
        json:
          childOf({
            json,
            name: "error"
          }) ?? EMPTY,
        name: "message"
      }) ?? "Gemini CLI reported an error";
    return [
      {
        kind: "failure",
        message
      }
    ] satisfies readonly StreamSignal[];
  }

  return {
    parse(line) {
      const json = objectOrUndefined(line);
      if (json === undefined) {
        return [];
      }

      switch (
        stringOf({
          json,
          name: "type"
        })
      ) {
        case "init":
          return sessionSignal({
            json,
            name: "session_id"
          });
        case "message":
          return message(json);
        case "tool_use":
          return activity.toolCall({
            tool:
              stringOf({
                json,
                name: "tool_name"
              }) ?? "",
            input: childOf({
              json,
              name: "parameters"
            }),
            vocabulary: GEMINI_TOOLS
          });
        case "error":
          return warningOf(
            stringOf({
              json,
              name: "message"
            })
          );
        case "result":
          return result(json);
        default:
          return [];
      }
    }
  } satisfies StreamParser;
}
