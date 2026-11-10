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

  // A drop-down of the agent's suggested models; a model chosen earlier that is not suggested stays listed
  function renderModel() {
    const select = byId("model");
    select.hidden = !state.model;
    if (!state.model) {
      return;
    }
    const { current, suggestions } = state.model;
    const names = ["", ...suggestions, ...(current && !suggestions.includes(current) ? [current] : [])];
    select.replaceChildren(
      ...names.map((name) =>
        Object.assign(document.createElement("option"), { value: name, textContent: name || "Default model" })
      )
    );
    select.value = current;
  }

  byId("model").addEventListener("change", (event) => send("setModel", { model: event.target.value }));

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
