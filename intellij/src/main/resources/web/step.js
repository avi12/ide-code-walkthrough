// The explanation shown under a walkthrough step's code, inside the editor.
"use strict";

(() => {
  const {
    send,
    on,
    renderMarkdown,
    paintAreaChip,
    Narration,
    bindComposer,
    renderReplyTarget,
    bindReplyTarget,
    bindStepNav,
    renderStepNav
  } = window.Walkthrough;
  function byId(id) {
    return document.getElementById(id);
  }

  const card = byId("card");
  const replyText = byId("reply-text");
  const replyTarget = byId("reply-target");
  const status = byId("narration-status");
  const subtitles = byId("subtitles");
  const playButton = byId("play");
  let stepKey = null;
  let isNarrationRequested = false;

  const narration = new Narration(subtitles, renderPlayButton, sentence =>
    send({
      type: "narrationFocus",
      data: {
        sentence
      }
    })
  );
  const fitReply = bindComposer({
    textarea: replyText,
    submit: submitReply
  });
  bindReplyTarget(replyTarget);

  // The IDE sizes the editor block to the card, so report every height change
  function reportHeight() {
    const height = Math.ceil(document.documentElement.getBoundingClientRect().height);
    window.scrollTo(0, 0);
    send({
      type: "height",
      data: {
        px: height
      }
    });
  }
  new ResizeObserver(reportHeight).observe(document.documentElement);

  // The IDE's editor would show its text cursor over the whole card, so the page says what cursor it wants
  let lastCursor = null;
  document.addEventListener("pointermove", event => {
    const cursor = getComputedStyle(event.target).cursor;
    if (cursor !== lastCursor) {
      lastCursor = cursor;
      send({
        type: "cursor",
        data: {
          cursor
        }
      });
    }
  });
  document.documentElement.addEventListener("mouseleave", () => {
    lastCursor = null;
  });

  bindStepNav({
    previous: byId("previous"),
    next: byId("next")
  });
  byId("reply").addEventListener("submit", event => {
    event.preventDefault();
    submitReply();
  });
  byId("sentence-back").addEventListener("click", () => narration.skip(-1));
  byId("sentence-forward").addEventListener("click", () => narration.skip(1));
  playButton.addEventListener("click", () => {
    if (narration.isPlaying) {
      narration.pause();
      return;
    }

    if (narration.isLoaded) {
      narration.play();
      return;
    }

    requestNarration();
  });

  function submitReply() {
    const text = replyText.value.trim();
    if (!text) {
      return;
    }

    send({
      type: "stepReply",
      data: {
        text
      }
    });
    replyText.value = "";
    fitReply();
  }

  function requestNarration() {
    if (isNarrationRequested) {
      return;
    }

    isNarrationRequested = true;
    showStatus("Preparing the voice...");
    send({ type: "narrate" });
  }

  function showStatus(text) {
    status.hidden = !text;
    status.textContent = text ?? "";
  }

  function renderPlayButton() {
    const isPlaying = narration.isPlaying;
    // An SVG element has no `hidden` property, so the attribute is what hides the other icon
    byId("play-icon").toggleAttribute("hidden", isPlaying);
    byId("pause-icon").toggleAttribute("hidden", !isPlaying);
    playButton.title = isPlaying ? "Pause" : "Read this step aloud";
    for (const id of ["sentence-back", "sentence-forward"]) {
      byId(id).classList.toggle("unloaded", !narration.isLoaded);
    }
  }

  on({
    type: "step",
    handler(step) {
      const isNewStep = step.key !== stepKey;
      if (isNewStep) {
        stepKey = step.key;
        narration.stop();
        isNarrationRequested = false;
        subtitles.hidden = true;
        showStatus(null);
        byId("title").textContent = step.title;
        byId("location").textContent = step.location;
        const area = byId("area");
        area.hidden = !step.area;

        if (step.area) {
          paintAreaChip({
            chip: area,
            area: step.area
          });
        }

        renderMarkdown({
          element: byId("explanation"),
          markdown: step.explanation
        });
        const diagram = byId("diagram");
        diagram.replaceChildren();

        if (step.mermaid) {
          renderMarkdown({
            element: diagram,
            markdown: "```mermaid\n" + step.mermaid + "\n```"
          });
        }
      }

      byId("position").textContent = `${step.index + 1} of ${step.count}`;
      renderStepNav({
        previous: byId("previous"),
        next: byId("next"),
        index: step.index,
        count: step.count
      });
      playButton.hidden = !step.isNarrationEnabled;
      renderReplyTarget({
        container: replyTarget,
        sendButton: byId("send"),
        view: step,
        chatLabel: "Reply"
      });

      if (isNewStep && step.isAutoPlay && step.isNarrationEnabled) {
        requestNarration();
      }

      reportHeight();
    }
  });

  on({
    type: "narration",
    async handler(clip) {
      if (clip.key !== stepKey) {
        return;
      }

      showStatus(null);
      narration.load(clip);
      subtitles.hidden = false;
      const isPlaying = await narration.play();
      if (!isPlaying) {
        showStatus("Press play to listen");
      }
    }
  });

  on({
    type: "narrationFailed",
    handler({ key, message }) {
      if (key !== stepKey) {
        return;
      }

      isNarrationRequested = false;
      showStatus(message);
    }
  });

  on({
    type: "focusReply",
    handler: () => replyText.focus()
  });

  card.addEventListener("keydown", event => {
    const isEscape = event.key === "Escape" && event.target === replyText;
    if (isEscape) {
      replyText.blur();
    }
  });
})();
