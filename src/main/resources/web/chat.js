// The chat tool window: renders the session the IDE pushes and sends the user's actions back.
"use strict";

(() => {
  const { send, on, renderMarkdown, bindComposer, renderReplyTarget, bindReplyTarget, bindStepNav, renderStepNav } =
    window.Walkthrough;
  const byId = (id) => document.getElementById(id);

  const messages = byId("messages");
  const turnsElement = byId("turns");
  const prompt = byId("prompt");
  const replyTarget = byId("reply-target");
  const rendered = new Map();
  let state = null;

  const fitPrompt = bindComposer(prompt, submit);
  bindReplyTarget(replyTarget);

  function submit() {
    const text = prompt.value.trim();
    if (!text) {
      return;
    }
    send("ask", { text });
    prompt.value = "";
    fitPrompt();
  }

  byId("send").addEventListener("click", submit);
  byId("cancel").addEventListener("click", () => send("cancel"));
  byId("new-chat").addEventListener("click", () => send("reset"));
  bindStepNav(byId("previous"), byId("next"));
  byId("mic").addEventListener("click", () => {
    // Voice typing types into the prompt; a Gemini Live conversation needs no focus
    if (!state?.voice?.isLive) {
      prompt.focus();
    }
    send("mic");
  });

  on("state", (next) => {
    state = next;
    render();
  });

  on("focusPrompt", ({ text }) => {
    if (text) {
      prompt.value = text;
      fitPrompt();
    }
    prompt.focus();
    prompt.setSelectionRange(prompt.value.length, prompt.value.length);
  });

  function render() {
    const isNearBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 40;

    byId("agent").textContent = state.agentName ?? "";
    renderModel();
    byId("empty").hidden = state.turns.length > 0 || state.isBusy;
    renderTurns();
    renderBusy();
    renderNavBar();
    renderReplyTarget(replyTarget, byId("send"), state, "Send");
    byId("mic").hidden = !state.isMicEnabled;
    renderVoice();

    if (isNearBottom) {
      messages.scrollTop = messages.scrollHeight;
    }
  }

  // One 16px line glyph per kind of model or agent, picked by what its name says; the stroke follows the theme
  const MODEL_ICONS = [
    [/opus|pro\b/, '<path d="M8 2l5 4-5 8-5-8z"/><path d="M3 6h10"/>'],
    [/sonnet|codex|claude/, '<path d="M8 2l1.6 4.4L14 8l-4.4 1.6L8 14l-1.6-4.4L2 8l4.4-1.6z"/>'],
    [/haiku|flash|mini/, '<path d="M3 13C3 7 7 3 13 3c0 6-4 10-10 10z"/><path d="M3 13l6-6"/>'],
    [/gpt|o\d/, '<path d="M8 2l5 3v6l-5 3-5-3V5z"/><circle cx="8" cy="8" r="1.6"/>'],
    [/gemini/, '<path d="M8 2c.4 3.6 2.4 5.6 6 6-3.6.4-5.6 2.4-6 6-.4-3.6-2.4-5.6-6-6 3.6-.4 5.6-2.4 6-6z"/>'],
    [/microsoft|copilot/, '<path d="M2 3h5v5H2zM9 3h5v5H9zM2 10h5v3H2zM9 10h5v3H9z"/>'],
    [/auto/, '<path d="M3 13L11 5M10 2v3M13 4h-3M13 8h-2M6 2v2"/>']
  ];
  const DEFAULT_MODEL_ICON = '<path d="M3 5h10M3 11h10"/><circle cx="6" cy="5" r="1.6"/><circle cx="10" cy="11" r="1.6"/>';

  function modelIcon(name) {
    const glyph = MODEL_ICONS.find(([pattern]) => pattern.test(name.toLowerCase()))?.[1] ?? DEFAULT_MODEL_ICON;
    return `<svg class="model-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">${glyph}</svg>`;
  }

  function escapeHtml(text) {
    return text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);
  }

  // The button reads "<agent> · <model>"; inside the menu the agent is the heading, so an entry is just its model
  function summaryLabel({ agent, agentName, model }) {
    const text = agent === "auto" ? agentName : `${agentName} · ${model || "default"}`;
    return `${modelIcon(model || agent)}<span>${escapeHtml(text)}</span>`;
  }

  function entryLabel({ agent, model }) {
    return `${modelIcon(model || agent)}<span>${model ? escapeHtml(model) : "Default"}</span>`;
  }

  const sameOption = (first, second) => first.agent === second.agent && first.model === second.model;

  function menuItem({ option, isSelected, label, onChoose }) {
    const item = document.createElement("li");
    item.role = "option";
    item.tabIndex = 0;
    item.ariaSelected = String(isSelected);
    item.innerHTML = label;
    item.addEventListener("click", onChoose);
    item.addEventListener("keydown", (event) => event.key === "Enter" && onChoose());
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
    const choose = (option) => () => {
      menu.open = false;
      send("setModel", { agent: option.agent, model: option.model });
    };
    const items = [];
    let lastAgent = null;
    for (const option of options) {
      const isAuto = option.agent === "auto";
      if (option.agent !== lastAgent && !isAuto) {
        items.push(groupHeading(option));
      }
      lastAgent = option.agent;
      items.push(
        menuItem({
          option,
          isSelected: sameOption(option, current),
          label: isAuto ? summaryLabel(option) : entryLabel(option),
          onChoose: choose(option)
        })
      );
    }
    byId("model-list").replaceChildren(...items);
  }

  document.addEventListener("click", (event) => {
    const menu = byId("model");
    menu.open &&= menu.contains(event.target);
  });

  // Turns never change once added, so each is built once and reused
  function renderTurns() {
    const keys = new Set();
    const elements = state.turns.map((turn) => {
      const key = `${turn.id}:${turn.role}:${turn.text}`;
      keys.add(key);
      if (!rendered.has(key)) {
        rendered.set(key, buildTurn(turn));
      }
      return rendered.get(key);
    });
    for (const key of [...rendered.keys()]) {
      if (!keys.has(key)) {
        rendered.delete(key);
      }
    }
    turnsElement.replaceChildren(...elements.map((entry) => entry.element));
    for (const [index, entry] of elements.entries()) {
      markCurrentStep(state.turns[index], entry.stepButtons);
    }
  }

  function buildTurn(turn) {
    const element = document.createElement("section");
    element.className = `turn ${turn.role.toLowerCase()}`;
    const stepButtons = [];
    if (turn.role === "USER") {
      element.textContent = turn.text;
      return { element, stepButtons };
    }
    if (turn.text) {
      const prose = document.createElement("div");
      renderMarkdown(prose, turn.text);
      element.append(prose);
    }
    if (turn.walkthrough) {
      element.append(buildWalkthrough(turn, stepButtons));
    }
    return { element, stepButtons };
  }

  function buildWalkthrough(turn, stepButtons) {
    const { walkthrough } = turn;
    const container = document.createElement("div");
    container.className = "walkthrough";
    const title = document.createElement("h3");
    title.className = "walkthrough-title";
    title.textContent = walkthrough.title;
    const summary = document.createElement("div");
    renderMarkdown(summary, walkthrough.summary);
    const list = document.createElement("ol");
    list.className = "steps";
    walkthrough.steps.forEach((step, index) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      const name = document.createElement("span");
      name.textContent = `${index + 1}. ${step.title}`;
      const location = document.createElement("span");
      location.className = "location mono";
      location.textContent = step.location;
      button.append(name, location);
      button.addEventListener("click", () => send("goTo", { turn: turn.id, stepIndex: index }));
      stepButtons.push(button);
      item.append(button);
      list.append(item);
    });
    container.append(title, summary, list);
    return container;
  }

  function markCurrentStep(turn, stepButtons) {
    const cursor = state.cursor;
    stepButtons.forEach((button, index) => {
      const isCurrent = cursor !== null && cursor !== undefined && cursor.turn === turn.id && cursor.stepIndex === index;
      if (isCurrent) {
        button.setAttribute("aria-current", "step");
      } else {
        button.removeAttribute("aria-current");
      }
    });
  }

  function renderBusy() {
    byId("busy").hidden = !state.isBusy;
    byId("progress-text").textContent = state.progress ?? "Working";
    byId("streaming").textContent = state.streamingText ?? "";
  }

  const voiceStates = {
    IDLE: { label: "Voice session ended", micTitle: "Start a voice conversation (Gemini Live)" },
    CONNECTING: { label: "Connecting to Gemini Live", micTitle: "Stop the voice conversation" },
    LISTENING: { label: "Listening", micTitle: "Stop the voice conversation" },
    SPEAKING: { label: "Gemini is speaking", micTitle: "Stop the voice conversation" },
    ERROR: { label: "Voice session stopped", micTitle: "Start a voice conversation (Gemini Live)" }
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
    renderStepNav(byId("previous"), byId("next"), cursor.stepIndex, state.stepCount);
  }
})();
