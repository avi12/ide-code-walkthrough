// Shared by the chat page and the in-editor step page: the bridge to the IDE, markdown, Mermaid and narration.
"use strict";

window.Walkthrough = (() => {
  const handlers = new Map();
  const outbox = [];
  let post = null;

  /** Colours an area chip: a common area by its stylesheet colour, a project's own part by a hue from its text. */
  function paintAreaChip({ chip, area }) {
    chip.textContent = area.label;
    chip.dataset.area = area.id;

    if (!area.id) {
      const hue = [...area.label].reduce((total, character) => (total * 31 + character.charCodeAt(0)) % 360, 7);
      chip.style.setProperty("--area-color", `hsl(${hue} 60% 55%)`);
    }
  }

  /** Sends a message to the IDE; queued until the IDE connects the bridge. */
  function send({ type, data = {} }) {
    const message = JSON.stringify({
      type,
      ...data
    });
    if (post) {
      post(message);
    } else {
      outbox.push(message);
    }
  }

  function on({ type, handler }) {
    handlers.set(type, handler);
  }

  // The IDE calls connect() after every page load and receive() for each message
  window.WalkthroughHost = {
    connect(postFunction) {
      post = postFunction;
      for (const message of outbox.splice(0)) {
        post(message);
      }
    },
    receive(message) {
      const handler = handlers.get(message.type);
      if (handler) {
        handler(message.data ?? {});
      }
    }
  };

  // Theme: the IDE's colors and fonts as CSS custom properties
  let isDark = false;
  on({
    type: "theme",
    handler(theme) {
      const root = document.documentElement;
      for (const [name, value] of Object.entries(theme.vars ?? {})) {
        root.style.setProperty(name, value);
      }
      root.dataset.theme = theme.isDark ? "dark" : "light";
      const hasChanged = isDark !== Boolean(theme.isDark);
      isDark = Boolean(theme.isDark);

      if (hasChanged && mermaidLoad) {
        mermaidLoad = null;
        for (const diagram of document.querySelectorAll(".diagram[data-source]")) {
          drawDiagram(diagram);
        }
      }
    }
  });

  // The IDE shows a hovered element's title as its own tooltip: the page says which element, after a short rest
  const tooltipDelayMs = 450;
  const millisecondsPerSecond = 1000;
  let tipTarget = null;
  let tipTimer = 0;
  let isTipShown = false;

  function hideTooltip() {
    clearTimeout(tipTimer);
    tipTarget = null;

    if (isTipShown) {
      isTipShown = false;
      send({
        type: "tooltip",
        data: {
          text: ""
        }
      });
    }
  }

  document.addEventListener("pointerover", event => {
    const target = event.target.closest?.("[title]") ?? null;
    if (target === tipTarget) {
      return;
    }

    hideTooltip();
    tipTarget = target;

    if (target) {
      tipTimer = setTimeout(() => {
        const box = target.getBoundingClientRect();
        isTipShown = true;
        send({
          type: "tooltip",
          data: {
            text: target.title,
            x: Math.round(box.left),
            y: Math.round(box.top),
            w: Math.round(box.width),
            h: Math.round(box.height)
          }
        });
      }, tooltipDelayMs);
    }
  });
  document.addEventListener("pointerdown", hideTooltip);
  document.documentElement.addEventListener("mouseleave", hideTooltip);

  // Links open in the system browser, never inside the page
  document.addEventListener("click", event => {
    const link = event.target.closest?.("a[href]");
    if (!link) {
      return;
    }

    event.preventDefault();
    const href = link.getAttribute("href");
    const isWebLink = /^https?:\/\//i.test(href);
    if (isWebLink) {
      send({
        type: "openLink",
        data: {
          url: href
        }
      });
    }
  });

  // Markdown, sanitized: agent text is untrusted
  function markdownToHtml(markdown) {
    const html = window.marked.parse(markdown ?? "", {
      gfm: true,
      breaks: false
    });
    return window.DOMPurify.sanitize(html, {
      USE_PROFILES: {
        html: true
      }
    });
  }

  /** Renders markdown into an element; fenced `mermaid` blocks become diagrams. */
  function renderMarkdown({ element, markdown }) {
    element.classList.add("markdown");
    element.innerHTML = markdownToHtml(markdown);
    for (const code of element.querySelectorAll("pre > code.language-mermaid")) {
      const diagram = createDiagram(code.textContent);
      code.parentElement.replaceWith(diagram);
    }
  }

  // Mermaid is large, so it loads only when a diagram is on the page
  let mermaidLoad = null;
  let diagramCount = 0;

  function loadMermaid() {
    if (mermaidLoad) {
      return mermaidLoad;
    }

    const isLoaded = Boolean(window.mermaid);
    const scriptLoad = isLoaded
      ? Promise.resolve()
      : new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "vendor/mermaid.min.js";
          script.onload = resolve;
          script.onerror = () => reject(new Error("Mermaid did not load"));
          document.head.append(script);
        });
    mermaidLoad = scriptLoad.then(() => {
      const style = getComputedStyle(document.documentElement);
      window.mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: isDark ? "dark" : "default",
        fontFamily: style.getPropertyValue("--font-ui").trim() || "sans-serif"
      });
      return window.mermaid;
    });
    return mermaidLoad;
  }

  function createDiagram(source) {
    const diagram = document.createElement("div");
    diagram.className = "diagram";
    diagram.dataset.source = source;
    drawDiagram(diagram);
    return diagram;
  }

  // Mermaid renders one diagram at a time, in the order they were asked for: concurrent renders share its
  // scratch elements and finish in any order, so a later diagram could appear before an earlier one
  let drawQueue = Promise.resolve();

  function drawDiagram(diagram) {
    diagram.classList.remove("failed");
    diagram.classList.add("drawing");
    diagram.replaceChildren(
      Object.assign(document.createElement("span"), {
        className: "muted",
        textContent: "Drawing diagram"
      })
    );
    drawQueue = drawQueue.then(() => renderDiagram(diagram));
    return drawQueue;
  }

  async function renderDiagram(diagram) {
    const source = diagram.dataset.source;
    try {
      const mermaid = await loadMermaid();
      diagramCount += 1;
      const { svg } = await mermaid.render(`diagram-${diagramCount}`, source);
      diagram.classList.remove("failed", "drawing");
      diagram.innerHTML = svg;
      for (const [index, shape] of diagram
        .querySelectorAll(".node, .actor, .statediagram-state, .classGroup, .entityBox")
        .entries()) {
        shape.style.setProperty("--i", String(index));
      }
    } catch (error) {
      diagram.classList.remove("drawing");
      diagram.classList.add("failed");
      diagram.replaceChildren();
      const message = document.createElement("div");
      message.className = "diagram-error";
      message.textContent = `The diagram could not be drawn: ${error?.message ?? error}`;
      const code = document.createElement("pre");
      code.className = "mono";
      code.textContent = source;
      diagram.append(message, code);
    }
  }

  /**
   * Plays a narration clip and highlights the word being spoken.
   * clip: { audio (base64), mimeType, spans: [{ text, word }], starts: [ms per word] }
   */
  class Narration {
    constructor(subtitles, onStateChange, onSentence) {
      this.onSentence = onSentence;
      this.sentenceWords = [];
      this.sentence = -1;
      this.subtitles = subtitles;
      this.onStateChange = onStateChange;
      this.audio = null;
      this.url = null;
      this.starts = [];
      this.wordElements = new Map();
      this.current = -1;
      this.frame = 0;
      this.sentenceStarts = [];
    }

    /** Jumps to the next sentence, or the one before (the current one restarts when it is well under way). */
    skip(direction) {
      if (!this.audio || this.sentenceStarts.length === 0) {
        return;
      }

      const now = this.audio.currentTime * 1000;
      const target = skipTarget({
        sentenceStarts: this.sentenceStarts,
        now,
        direction
      });
      this.audio.currentTime = target / millisecondsPerSecond;
      this.highlight(
        wordIndexAt({
          starts: this.starts,
          milliseconds: target
        })
      );
    }

    load(clip) {
      this.stop();
      const bytes = Uint8Array.from(atob(clip.audio), character => character.charCodeAt(0));
      this.url = URL.createObjectURL(new Blob([bytes], { type: clip.mimeType }));
      this.audio = new Audio(this.url);
      this.starts = clip.starts ?? [];
      this.renderSubtitles(clip.spans ?? []);
      this.sentenceWords = sentenceStartWords(clip.spans ?? []).filter(word => this.starts[word] !== undefined);
      this.sentenceStarts = this.sentenceWords.map(word => this.starts[word]);
      this.sentence = -1;
      this.audio.addEventListener("play", () => this.tick());
      this.audio.addEventListener("pause", () => this.changed());
      this.audio.addEventListener("ended", () => {
        this.highlight(-1);
        this.changed();
      });
    }

    get isLoaded() {
      return this.audio !== null;
    }

    get isPlaying() {
      return Boolean(this.audio) && !this.audio.paused && !this.audio.ended;
    }

    /** Resolves false when the page may not play without a click (autoplay policy). */
    async play() {
      if (!this.audio) {
        return false;
      }

      try {
        await this.audio.play();
        this.changed();
        return true;
      } catch {
        this.changed();
        return false;
      }
    }

    pause() {
      this.audio?.pause();
    }

    stop() {
      cancelAnimationFrame(this.frame);

      if (this.audio) {
        this.audio.pause();
        this.audio = null;
      }

      if (this.url) {
        URL.revokeObjectURL(this.url);
        this.url = null;
      }

      this.current = -1;

      if (this.sentence !== -1) {
        this.sentence = -1;
        this.onSentence?.(-1);
      }

      this.changed();
    }

    renderSubtitles(spans) {
      this.wordElements.clear();
      this.subtitles.replaceChildren();
      for (const span of spans) {
        const isWord = Number.isInteger(span.word) && span.word >= 0;
        if (!isWord) {
          this.subtitles.append(document.createTextNode(span.text));
          continue;
        }

        const element = document.createElement("span");
        element.className = "word";
        element.textContent = span.text;
        this.wordElements.set(span.word, element);
        this.subtitles.append(element);
      }
    }

    tick() {
      if (!this.audio) {
        return;
      }

      this.highlight(
        wordIndexAt({
          starts: this.starts,
          milliseconds: this.audio.currentTime * millisecondsPerSecond
        })
      );

      if (this.isPlaying) {
        this.frame = requestAnimationFrame(() => this.tick());
      }
    }

    highlight(index) {
      if (index === this.current) {
        return;
      }

      this.current = index;
      const sentence = index < 0 ? -1 : this.sentenceWords.findLastIndex(word => word <= index);
      if (sentence !== this.sentence) {
        this.sentence = sentence;
        this.onSentence?.(sentence);
      }

      for (const [word, element] of this.wordElements) {
        element.classList.toggle("current", word === index);
        element.classList.toggle("spoken", index >= 0 && word < index);
      }
    }

    changed() {
      this.onStateChange?.(this);
    }
  }

  const sentenceEnd = /[.!?…]["')\]]*$/;
  const sentenceBreak = /[.!?…]|\n\s*\n/;
  const sentenceRestartMs = 1500;

  /** The index of the first word of each sentence of the spoken text. */
  function sentenceStartWords(spans) {
    const words = [];
    let isSentenceStart = true;
    for (const span of spans) {
      const isWord = Number.isInteger(span.word) && span.word >= 0;
      if (isWord) {
        if (isSentenceStart) {
          words.push(span.word);
        }

        isSentenceStart = sentenceEnd.test(span.text.trim());
      } else if (sentenceBreak.test(span.text)) {
        isSentenceStart = true;
      }
    }
    return words;
  }

  /** The time to jump to: forwards the next sentence start; backwards this sentence's start, or the previous one. */
  function skipTarget({ sentenceStarts, now, direction }) {
    if (direction > 0) {
      return sentenceStarts.find(start => start > now + 1) ?? sentenceStarts.at(-1);
    }

    const index = sentenceStarts.findLastIndex(start => start <= now);
    const isEarly = index >= 0 && now - sentenceStarts[index] < sentenceRestartMs;
    return sentenceStarts[Math.max(0, isEarly ? index - 1 : index)] ?? 0;
  }

  /** The last word whose start is at or before the time, or -1 before the first word. */
  function wordIndexAt({ starts, milliseconds }) {
    let low = 0;
    let high = starts.length - 1;
    let found = -1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (starts[middle] <= milliseconds) {
        found = middle;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }
    return found;
  }

  /** A textarea where Enter sends and Shift+Enter starts a new line. */
  function bindComposer({ textarea, submit }) {
    textarea.addEventListener("keydown", event => {
      const isSend = event.key === "Enter" && !event.shiftKey && !event.isComposing;
      if (isSend) {
        event.preventDefault();
        submit();
      }
    });
    function fit() {
      textarea.style.height = "auto";
      textarea.style.height = `${textarea.scrollHeight}px`;
    }
    textarea.addEventListener("input", fit);
    return fit;
  }

  /**
   * Renders the Chat / PADE toggle (hidden when there is no PADE session to reply to) and names the send button
   * after where the text will go.
   */
  function renderReplyTarget({ container, sendButton, view, chatLabel }) {
    container.hidden = !view.canReplyToPade;
    for (const button of container.querySelectorAll("button[data-target]")) {
      button.setAttribute("aria-pressed", String(button.dataset.target === view.replyTarget));
    }
    sendButton.textContent = view.replyTarget === "PADE" ? "Send to PADE" : chatLabel;
  }

  const replyTargets = [
    {
      target: "CHAT",
      label: "Chat",
      title: "Ask the plugin's agent"
    },
    {
      target: "PADE",
      label: "PADE",
      title: "Send to the PADE session this IDE was opened from"
    }
  ];

  /** Fills an empty toggle container with the Chat / PADE buttons and sends the user's choice. */
  function bindReplyTarget(container) {
    for (const { target, label, title } of replyTargets) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.target = target;
      button.title = title;
      button.textContent = label;
      container.append(button);
    }
    container.addEventListener("click", event => {
      const button = event.target.closest("button[data-target]");
      if (button) {
        send({
          type: "setTarget",
          data: {
            target: button.dataset.target
          }
        });
      }
    });
  }

  /** Wires previous / next buttons to the walkthrough cursor. */
  function bindStepNav({ previous, next }) {
    previous.addEventListener("click", () => send({ type: "previous" }));
    next.addEventListener("click", () => send({ type: "next" }));
  }

  /** Enables previous / next for a 0-based step index out of count. */
  function renderStepNav({ previous, next, index, count }) {
    previous.disabled = index <= 0;
    next.disabled = index >= count - 1;
  }

  return {
    send,
    bindStepNav,
    renderStepNav,
    on,
    renderMarkdown,
    paintAreaChip,
    Narration,
    bindComposer,
    renderReplyTarget,
    bindReplyTarget
  };
})();
