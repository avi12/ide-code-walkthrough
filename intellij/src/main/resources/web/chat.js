// The chat tool window: renders the session the IDE pushes and sends the user's actions back.
"use strict";

(() => {
  const {
    send,
    on,
    renderMarkdown,
    paintAreaChip,
    bindComposer,
    renderReplyTarget,
    bindReplyTarget,
    bindStepNav,
    renderStepNav
  } = window.Walkthrough;
  function byId(id) {
    return document.getElementById(id);
  }

  const messages = byId("messages");
  const turnsElement = byId("turns");
  const prompt = byId("prompt");
  const replyTarget = byId("reply-target");
  const rendered = new Map();
  let state = null;

  const fitPrompt = bindComposer({
    textarea: prompt,
    submit
  });
  bindReplyTarget(replyTarget);

  function submit() {
    const text = prompt.value.trim();
    if (!text) {
      return;
    }

    send({
      type: "ask",
      data: {
        text
      }
    });
    prompt.value = "";
    fitPrompt();
  }

  byId("send").addEventListener("click", submit);
  byId("cancel").addEventListener("click", () => send({ type: "cancel" }));
  byId("new-chat").addEventListener("click", () => send({ type: "reset" }));
  bindStepNav({
    previous: byId("previous"),
    next: byId("next")
  });
  byId("mic").addEventListener("click", () => {
    // Voice typing types into the prompt; a Gemini Live conversation needs no focus
    if (!state?.voice?.isLive) {
      prompt.focus();
    }

    send({ type: "mic" });
  });

  on({
    type: "state",
    handler(next) {
      state = next;
      render();
    }
  });

  on({
    type: "focusPrompt",
    handler({ text }) {
      if (text) {
        prompt.value = text;
        fitPrompt();
      }

      prompt.focus();
      prompt.setSelectionRange(prompt.value.length, prompt.value.length);
    }
  });

  function render() {
    const isNearBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 40;

    byId("agent").textContent = state.agentName ?? "";
    renderModel();
    renderEffort();
    renderRecents();
    byId("empty").hidden = state.turns.length > 0 || state.isBusy;
    renderTurns();
    renderBusy();
    renderNavBar();
    renderReplyTarget({
      container: replyTarget,
      sendButton: byId("send"),
      view: state,
      chatLabel: "Send"
    });
    byId("mic").hidden = !state.isMicEnabled;
    renderVoice();

    if (isNearBottom) {
      messages.scrollTop = messages.scrollHeight;
    }
  }

  // One 16px line glyph and colour per model or agent, found by what its name says; first match wins
  // The API agents scale their glyph down for a corner badge: a key (paid, sends code out) or a house (runs here)
  const badges = {
    key: '<circle cx="10.4" cy="11.6" r="1.5"/><path d="M11.5 12.7l3 3M13.4 14.6l1.2-1.2"/>',
    local: '<path d="M9 12.6l3-2.8 3 2.8M10 12v3.2h4V12"/>'
  };
  const modelIcons = [
    {
      pattern: /^anthropic-api$/,
      color: "#d97757",
      badge: "key",
      glyph: '<path d="M8 2v12M2 8h12M3.8 3.8l8.4 8.4M12.2 3.8l-8.4 8.4"/>'
    },
    {
      pattern: /^openai-api$/,
      color: "#10a37f",
      badge: "key",
      glyph: '<path d="M8 2l5 3v6l-5 3-5-3V5z"/><circle cx="8" cy="8" r="1.6"/>'
    },
    {
      pattern: /^gemini-api$/,
      color: "#6f7cf7",
      badge: "key",
      glyph: '<path d="M8 2c.4 3.6 2.4 5.6 6 6-3.6.4-5.6 2.4-6 6-.4-3.6-2.4-5.6-6-6 3.6-.4 5.6-2.4 6-6z"/>'
    },
    {
      pattern: /^meta-api$/,
      color: "#0a7cff",
      badge: "key",
      glyph:
        '<path d="M2 11c0-4 2-7 3.6-7S8 8 8 8s.8-4 2.4-4S14 7 14 11c0 1.4-.8 2-1.6 2-2 0-2.6-5-4.4-5S5.6 13 3.6 13C2.8 13 2 12.4 2 11z"/>'
    },
    {
      pattern: /^xai-api$/,
      color: "#9aa4b5",
      badge: "key",
      glyph: '<path d="M3 3l10 10M13 3l-10 10M11 13l2.2-2.2"/>'
    },
    {
      pattern: /^mistral-api$/,
      color: "#ff8205",
      badge: "key",
      glyph: '<path d="M2 3v10M2 3l3 3.5L8 3l3 3.5L14 3v10M8 7v6"/>'
    },
    {
      pattern: /^deepseek-api$/,
      color: "#4d6bfe",
      badge: "key",
      glyph:
        '<path d="M2 9c2-4 7-5 11-2-1-2-3-3-5-3-4 0-6 3-6 5zM13 7c0 4-3 6-6 6-2 0-4-1-4-3"/><circle cx="10.5" cy="7.5" r=".6"/>'
    },
    {
      pattern: /^groq-api$/,
      color: "#f55036",
      badge: "key",
      glyph: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5.5v5M5.5 8h5"/>'
    },
    {
      pattern: /^openrouter-api$/,
      color: "#8b7cf6",
      badge: "key",
      glyph: '<path d="M2 11h3c2 0 2-6 4.5-6H14M11.5 2.5L14 5l-2.5 2.5M2 5h3M9 11h5M11.5 8.5L14 11l-2.5 2.5"/>'
    },
    {
      pattern: /^ollama$/,
      color: "#d4a373",
      badge: "local",
      glyph:
        '<path d="M9.5 2v2.5M11.5 2v2.5M12 14V6.5c0-1.2-.8-2-2-2H5C3.8 4.5 3 5.2 3 6.2S3.8 8 5 8h3v6"/><path d="M9 6.2h.01"/>'
    },
    {
      pattern: /^lm-studio$/,
      color: "#3b9ae8",
      badge: "local",
      glyph: '<path d="M8 2l6 3-6 3-6-3zM2 8l6 3 6-3M2 11l6 3 6-3"/>'
    },
    {
      pattern: /^openai-compatible$/,
      color: "#2fb8d6",
      glyph: '<path d="M5.5 2v3M10.5 2v3M4 5h8v3a4 4 0 0 1-8 0zM8 12v2"/>'
    },
    {
      pattern: /opus/,
      color: "#e0a526",
      glyph: '<path d="M2 12l1-7 3.5 3L8 3l1.5 5L13 5l1 7z"/>'
    },
    {
      pattern: /sonnet/,
      color: "#d97757",
      glyph: '<path d="M13 2C8 3 5 6 4 12l-1 2M4 12c4 0 7-2 9-10M6 9h4"/>'
    },
    {
      pattern: /haiku/,
      color: "#4caf7d",
      glyph: '<path d="M3 13C3 7 7 3 13 3c0 6-4 10-10 10zM3 13l6-6"/>'
    },
    {
      pattern: /gpt.*codex/,
      color: "#0ea5a5",
      glyph: '<path d="M8 2l5 3v6l-5 3-5-3V5zM6.6 6.4L5 8l1.6 1.6M9.4 6.4L11 8 9.4 9.6"/>'
    },
    {
      pattern: /gpt|^o\d/,
      color: "#10a37f",
      glyph: '<path d="M8 2l5 3v6l-5 3-5-3V5z"/><circle cx="8" cy="8" r="1.6"/>'
    },
    {
      pattern: /llama/,
      color: "#d4a373",
      glyph:
        '<path d="M9.5 2v2.5M11.5 2v2.5M12 14V6.5c0-1.2-.8-2-2-2H5C3.8 4.5 3 5.2 3 6.2S3.8 8 5 8h3v6"/><path d="M9 6.2h.01"/>'
    },
    {
      pattern: /flash/,
      color: "#f5a60b",
      glyph: '<path d="M9 2L4 9h4l-1 5 5-7H8z"/>'
    },
    {
      pattern: /gemini/,
      color: "#6f7cf7",
      glyph: '<path d="M8 2c.4 3.6 2.4 5.6 6 6-3.6.4-5.6 2.4-6 6-.4-3.6-2.4-5.6-6-6 3.6-.4 5.6-2.4 6-6z"/>'
    },
    {
      pattern: /^claude$/,
      color: "#d97757",
      glyph: '<path d="M8 2v12M2 8h12M3.8 3.8l8.4 8.4M12.2 3.8l-8.4 8.4"/>'
    },
    {
      pattern: /^codex$/,
      color: "#10a37f",
      glyph: '<rect x="2" y="3" width="12" height="10" rx="2"/><path d="M5 7l2 1.5L5 10M8.5 10.5H11"/>'
    },
    {
      pattern: /^opencode$/,
      color: "#8a94a6",
      glyph: '<path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5M9 3L7 13"/>'
    },
    {
      pattern: /microsoft/,
      color: "#2f8bff",
      glyph: '<path d="M2 3h5v5H2zM9 3h5v5H9zM2 10h5v3H2zM9 10h5v3H9z"/>'
    },
    {
      pattern: /^copilot$/,
      color: "#a371f7",
      glyph: '<rect x="2" y="5" width="12" height="6" rx="3"/><path d="M5.5 7.5v1M10.5 7.5v1"/>'
    },
    {
      pattern: /auto/,
      color: "#e05fb0",
      glyph: '<path d="M3 13L11 5M10 2v3M13 4h-3M13 8h-2M6 2v2"/>'
    }
  ];
  const defaultModelIcon = {
    color: "#8a94a6",
    glyph: '<path d="M3 5h10M3 11h10"/><circle cx="6" cy="5" r="1.6"/><circle cx="10" cy="11" r="1.6"/>'
  };

  function modelIcon(name) {
    const { color, glyph, badge } =
      modelIcons.find(({ pattern }) => pattern.test(name.toLowerCase())) ?? defaultModelIcon;
    const body = badge
      ? `<g transform="scale(.8)">${glyph}</g><circle class="icon-badge-bg" cx="12" cy="12" r="4.2" stroke="none"/><g class="icon-badge">${badges[badge]}</g>`
      : glyph;
    return `<svg class="model-icon" style="color:${color}" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
  }

  function escapeHtml(text) {
    return text.replace(/[&<>"]/g, char => `&#${char.charCodeAt(0)};`);
  }

  // The button reads "<agent> · <model>"; inside the menu the agent is the heading, so an entry is just its model
  function summaryLabel({ agent, agentName, model }) {
    const text = agent === "auto" ? agentName : `${agentName} · ${model || "default"}`;
    return `${modelIcon(model || agent)}<span>${escapeHtml(text)}</span>`;
  }

  function entryLabel({ agent, model }) {
    return `${modelIcon(model || agent)}<span>${model ? escapeHtml(model) : "Default"}</span>`;
  }

  function sameOption({ first, second }) {
    return first.agent === second.agent && first.model === second.model;
  }

  function menuItem({ isSelected, label, onChoose }) {
    const item = document.createElement("li");
    item.role = "option";
    item.tabIndex = 0;
    item.ariaSelected = String(isSelected);
    item.innerHTML = label;
    item.addEventListener("click", onChoose);
    item.addEventListener("keydown", event => event.key === "Enter" && onChoose());
    return item;
  }

  function groupHeading({ agent, agentName }) {
    const heading = document.createElement("li");
    heading.role = "presentation";
    heading.className = "model-group";
    heading.innerHTML = `${modelIcon(agent)}<span>${escapeHtml(agentName)}</span>`;
    return heading;
  }

  // Auto first, then one group per agent installed here (and Microsoft Copilot on Windows), the one in use marked
  function renderModel() {
    const menu = byId("model");
    menu.hidden = !state.model;

    if (!state.model) {
      return;
    }

    const { current, options } = state.model;
    menu.querySelector("summary").innerHTML = summaryLabel(current);
    function choose(option) {
      return () => {
        menu.open = false;
        send({
          type: "setModel",
          data: {
            agent: option.agent,
            model: option.model
          }
        });
      };
    }
    const items = [];
    let lastAgent = null;
    for (const option of options) {
      const isAuto = option.agent === "auto";
      const isNewAgentGroup = option.agent !== lastAgent && !isAuto;
      if (isNewAgentGroup) {
        items.push(groupHeading(option));
      }

      lastAgent = option.agent;
      items.push(
        menuItem({
          isSelected: sameOption({
            first: option,
            second: current
          }),
          label: isAuto ? summaryLabel(option) : entryLabel(option),
          onChoose: choose(option)
        })
      );
    }
    byId("model-list").replaceChildren(...items);
  }

  // Effort levels read as rising signal bars, cooler to hotter
  const effortColors = {
    "": "#8a94a6",
    low: "#4caf7d",
    medium: "#3b9ae8",
    high: "#e0a526",
    xhigh: "#e8743b",
    max: "#e5484d"
  };
  const effortBars = {
    "": 0,
    low: 1,
    medium: 2,
    high: 3,
    xhigh: 4,
    max: 5
  };
  const barHeights = [4, 6, 8, 10, 12];

  function effortIcon(id) {
    const lit = effortBars[id] ?? 0;
    const bars = barHeights.map((height, index) => {
      const opacity = index < lit ? "1" : "0.25";
      return `<rect x="${1.5 + index * 3}" y="${14 - height}" width="2" height="${height}" rx="0.8" fill="currentColor" opacity="${opacity}"/>`;
    });
    const color = effortColors[id] ?? effortColors[""];
    return `<svg class="model-icon" style="color:${color}" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${bars.join("")}</svg>`;
  }

  function effortLabel({ id, label }) {
    return `${effortIcon(id)}<span>${escapeHtml(label)}</span>`;
  }

  const agoUnits = [
    ["day", 86_400_000],
    ["hour", 3_600_000],
    ["minute", 60_000]
  ];
  const ago = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

  function agoText(time) {
    const elapsed = Date.now() - time;
    const [unit, size] = agoUnits.find(([, length]) => elapsed >= length) ?? ["minute", 60_000];
    return ago.format(-Math.floor(elapsed / size), unit);
  }

  // Past chats, newest first; each opens on click, has its own delete, and the menu can clear them all
  function renderRecents() {
    const menu = byId("recents");
    const recents = state.recents ?? [];
    const items = recents.map(recent => {
      const item = document.createElement("li");
      item.role = "option";
      item.tabIndex = 0;
      item.className = "recent";
      const text = document.createElement("div");
      text.className = "recent-text";
      const title = Object.assign(document.createElement("span"), {
        className: "recent-title",
        textContent: recent.title
      });
      const detail = Object.assign(document.createElement("span"), {
        className: "recent-detail muted",
        textContent: [recent.agentName, agoText(recent.updatedAt)].filter(Boolean).join(" \u00b7 ")
      });
      text.append(title, detail);
      const remove = Object.assign(document.createElement("button"), {
        type: "button",
        className: "icon recent-delete",
        title: "Delete this chat",
        textContent: "\u00d7"
      });
      remove.addEventListener("click", event => {
        event.stopPropagation();
        send({
          type: "deleteRecent",
          data: {
            id: recent.id
          }
        });
      });
      function open() {
        menu.open = false;
        send({
          type: "openRecent",
          data: {
            id: recent.id
          }
        });
      }
      item.addEventListener("click", open);
      item.addEventListener("keydown", event => event.key === "Enter" && open());
      item.append(text, remove);
      return item;
    });
    const clear = Object.assign(document.createElement("li"), {
      className: "recents-clear",
      role: "presentation"
    });
    const clearButton = Object.assign(document.createElement("button"), {
      type: "button",
      textContent: "Delete all"
    });
    clearButton.addEventListener("click", () => send({ type: "clearRecents" }));
    clear.append(clearButton);
    const empty = Object.assign(document.createElement("li"), {
      className: "recents-empty muted",
      role: "presentation",
      textContent: "No recent chats"
    });
    byId("recents-list").replaceChildren(...(recents.length ? [...items, clear] : [empty]));
  }

  function renderEffort() {
    const menu = byId("effort");
    menu.hidden = !state.effort;

    if (!state.effort) {
      return;
    }

    // Highest first: the menu opens upward, so the default ends up beside the button
    const levels = [...state.effort.levels].reverse().concat({
      id: "",
      label: "Default effort"
    });
    const current = levels.find(({ id }) => id === state.effort.current) ?? levels[0];
    const shown = current.id
      ? {
          id: current.id,
          label: `${current.label} effort`
        }
      : current;
    menu.querySelector("summary").innerHTML = effortLabel(shown);
    byId("effort-list").replaceChildren(
      ...levels.map(level =>
        menuItem({
          isSelected: level.id === current.id,
          label: effortLabel(level),
          onChoose() {
            menu.open = false;
            send({
              type: "setEffort",
              data: {
                effort: level.id
              }
            });
          }
        })
      )
    );
  }

  document.addEventListener("click", event => {
    for (const menu of [byId("model"), byId("effort"), byId("recents")]) {
      menu.open &&= menu.contains(event.target);
    }
  });

  // Turns never change once added, so each is built once and reused
  function renderTurns() {
    const keys = new Set();
    let hasNewTurn = false;
    const elements = state.turns.map(turn => {
      const key = `${turn.id}:${turn.role}:${turn.text}`;
      keys.add(key);

      if (!rendered.has(key)) {
        rendered.set(key, buildTurn(turn));
        hasNewTurn = true;
      }

      return rendered.get(key);
    });
    for (const key of rendered.keys()) {
      if (!keys.has(key)) {
        rendered.delete(key);
      }
    }
    turnsElement.replaceChildren(...elements.map(entry => entry.element));
    for (const [index, entry] of elements.entries()) {
      markCurrentStep({
        turn: state.turns[index],
        stepButtons: entry.stepButtons
      });
    }

    if (hasNewTurn) {
      repaintSoon();
    }
  }

  // The IDE's embedded browser can leave freshly added elements unpainted until the pointer crosses them;
  // a one-frame opacity change (no layout, so the scroll position stays) makes it paint them
  function repaintSoon() {
    requestAnimationFrame(() => {
      turnsElement.style.opacity = "0.999";
      requestAnimationFrame(() => {
        turnsElement.style.opacity = "";
      });
    });
  }

  function buildTurn(turn) {
    const element = document.createElement("section");
    element.className = `turn ${turn.role.toLowerCase()}`;
    const stepButtons = [];
    if (turn.role === "USER") {
      element.textContent = turn.text;
      return {
        element,
        stepButtons
      };
    }

    if (turn.text) {
      const prose = document.createElement("div");
      renderMarkdown({
        element: prose,
        markdown: turn.text
      });
      element.append(prose);
    }

    if (turn.walkthrough) {
      element.append(
        buildWalkthrough({
          turn,
          stepButtons
        })
      );
    }

    return {
      element,
      stepButtons
    };
  }

  function buildWalkthrough({ turn, stepButtons }) {
    const { walkthrough } = turn;
    const container = document.createElement("div");
    container.className = "walkthrough";
    const title = document.createElement("h3");
    title.className = "walkthrough-title";
    title.textContent = walkthrough.title;
    const summary = document.createElement("div");
    renderMarkdown({
      element: summary,
      markdown: walkthrough.summary
    });
    const list = document.createElement("ol");
    list.className = "steps";
    let lastArea = null;
    for (const [index, step] of walkthrough.steps.entries()) {
      const label = step.area?.label ?? null;
      if (label !== lastArea) {
        lastArea = label;

        if (label) {
          const heading = Object.assign(document.createElement("li"), { role: "presentation" });
          heading.className = "area-heading";
          const chip = Object.assign(document.createElement("span"), { className: "area-chip" });
          paintAreaChip({
            chip,
            area: step.area
          });
          heading.append(chip);
          list.append(heading);
        }
      }

      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      const name = document.createElement("span");
      name.textContent = `${index + 1}. ${step.title}`;
      const location = document.createElement("span");
      location.className = "location mono";
      location.textContent = step.location;
      button.append(name, location);
      button.addEventListener("click", () =>
        send({
          type: "goTo",
          data: {
            turn: turn.id,
            stepIndex: index
          }
        })
      );
      stepButtons.push(button);
      item.append(button);
      list.append(item);
    }
    container.append(title, summary, list);
    return container;
  }

  function markCurrentStep({ turn, stepButtons }) {
    const cursor = state.cursor;
    for (const [index, button] of stepButtons.entries()) {
      const isCurrent =
        cursor !== null && cursor !== undefined && cursor.turn === turn.id && cursor.stepIndex === index;
      if (isCurrent) {
        button.setAttribute("aria-current", "step");
      } else {
        button.removeAttribute("aria-current");
      }
    }
  }

  function renderBusy() {
    byId("busy").hidden = !state.isBusy;
    byId("progress-text").textContent = state.progress ?? "Working";
    renderStreaming(state.streamingText ?? "");
  }

  const walkthroughFence = "```walkthrough";

  // The prose streams as formatted text; the walkthrough's JSON never shows raw, only how far it has got
  function renderStreaming(text) {
    const container = byId("streaming");
    const fenceAt = text.indexOf(walkthroughFence);
    const prose = fenceAt === -1 ? text : text.slice(0, fenceAt);
    const proseElement =
      container.querySelector(".stream-prose") ??
      container.appendChild(Object.assign(document.createElement("div"), { className: "stream-prose" }));
    const noteElement =
      container.querySelector(".stream-note") ??
      container.appendChild(Object.assign(document.createElement("div"), { className: "stream-note muted" }));
    renderMarkdown({
      element: proseElement,
      markdown: prose
    });
    const steps = fenceAt === -1 ? 0 : (text.slice(fenceAt).match(/"startLine"/g) ?? []).length;
    noteElement.hidden = fenceAt === -1;
    noteElement.textContent =
      steps === 0
        ? "Writing the walkthrough"
        : `Writing the walkthrough: ${steps} ${steps === 1 ? "step" : "steps"} so far`;
  }

  const voiceStates = {
    IDLE: {
      label: "Voice session ended",
      micTitle: "Start a voice conversation (Gemini Live)"
    },
    CONNECTING: {
      label: "Connecting to Gemini Live",
      micTitle: "Stop the voice conversation"
    },
    LISTENING: {
      label: "Listening",
      micTitle: "Stop the voice conversation"
    },
    SPEAKING: {
      label: "Gemini is speaking",
      micTitle: "Stop the voice conversation"
    },
    ERROR: {
      label: "Voice session stopped",
      micTitle: "Start a voice conversation (Gemini Live)"
    }
  };

  // The Gemini Live conversation: the mic button's state, and live captions of what both sides said
  function renderVoice() {
    const { voice } = state;
    const mic = byId("mic");
    const section = byId("voice");
    const isShown = voice.state !== "IDLE" || voice.captions.length > 0;
    section.hidden = !isShown;
    section.dataset.state = voice.state;

    if (voice.isLive) {
      mic.dataset.state = voice.state;
      mic.title = voiceStates[voice.state].micTitle;
      mic.setAttribute("aria-pressed", String(voice.state !== "IDLE" && voice.state !== "ERROR"));
    } else {
      delete mic.dataset.state;
      mic.title = "Dictate with Windows voice typing";
      mic.removeAttribute("aria-pressed");
    }

    byId("voice-state").textContent = voiceStates[voice.state].label;
    const error = byId("voice-error");
    error.hidden = !voice.error;
    error.textContent = voice.error ?? "";
    byId("captions").replaceChildren(...voice.captions.map(buildCaption));
  }

  function buildCaption(caption) {
    const item = document.createElement("li");
    item.dataset.speaker = caption.speaker;
    item.dataset.open = String(caption.isOpen);
    const speaker = document.createElement("span");
    speaker.className = "speaker";
    speaker.textContent = caption.speaker === "USER" ? "You:" : "Gemini:";
    const text = document.createElement("span");
    text.className = "text";
    text.textContent = caption.text;
    item.append(speaker, text);
    return item;
  }

  function renderNavBar() {
    const cursor = state.cursor;
    const hasCursor = cursor !== null && cursor !== undefined && state.stepCount > 0;
    byId("step-nav").hidden = !hasCursor;

    if (!hasCursor) {
      return;
    }

    const position = `Step ${cursor.stepIndex + 1} of ${state.stepCount}`;
    byId("step-position").textContent = state.currentStepTitle ? `${position} · ${state.currentStepTitle}` : position;
    renderStepNav({
      previous: byId("previous"),
      next: byId("next"),
      index: cursor.stepIndex,
      count: state.stepCount
    });
  }
})();
