const assessmentIntegrity = (() => {
  const root = document.documentElement;
  const shell = document.querySelector(".test-shell");
  const warning = document.querySelector("#translation-warning");
  const recheckStatus = document.querySelector("#translation-recheck-status");
  const recheckButton = document.querySelector("#translation-recheck");
  const nativeDialog = typeof warning.showModal === "function";
  const watchedContent = {
    transition: "#transition-title, #transition-text, #transition-continue-button",
    question: "#level-kicker, #question-progress, #question-prompt, #choice-list",
    reading: "#reading-title, #reading-instructions, #reading-passage, #reading-question-list, #reading-submit-button",
    writing: "#writing-screen-title, #writing-level-note, #a0-writing-instructions, #a0-writing-list, #writing-task-summary, #writing-hint-list, #writing-prompt, #writing-input, #writing-image, #writing-image-fallback, #writing-feedback, #writing-check-button, #writing-results-button"
  };
  const translationClasses = ["translated-ltr", "translated-rtl"];
  const rules = Object.assign({
    significantAttemptsForTeacherReview: 3,
    awayMillisecondsForReview: 10000,
    tabSwitchesForReview: 2
  }, window.HUNKY_DORY_CONFIG?.integrity);
  let startedAt;
  let completedAt;
  let startedTick;
  let awaySince;
  let counts;
  let completion;
  let selector;
  let baseline;
  let lastSignal;
  let paused;
  let deferredAdvance;
  let previousFocus;

  function reset() {
    startedAt = null;
    completedAt = null;
    startedTick = null;
    awaySince = null;
    completion = null;
    counts = {
      confirmedTranslationEvents: 0,
      suspectedTranslationEvents: 0,
      translationWarnings: 0,
      copyAttempts: 0,
      writingPasteAttempts: 0,
      tabSwitches: 0,
      awayMilliseconds: 0
    };
    selector = null;
    baseline = "";
    lastSignal = null;
    paused = false;
    deferredAdvance = null;
    if (warning.hasAttribute("open")) closeWarning();
  }

  function trackVisibility() {
    if (!startedAt || completedAt) return;
    if (document.hidden && awaySince === null) {
      awaySince = performance.now();
      counts.tabSwitches += 1;
    } else if (!document.hidden) {
      finishAwayPeriod();
    }
  }

  function finishAwayPeriod() {
    if (awaySince === null) return;
    counts.awayMilliseconds += Math.round(performance.now() - awaySince);
    awaySince = null;
  }

  function snapshot() {
    if (!selector) return "";
    return JSON.stringify(Array.from(shell.querySelectorAll(selector), element => [
      element.textContent,
      [element, ...element.querySelectorAll("[alt], [placeholder], [aria-label]")].map(node =>
        ["alt", "placeholder", "aria-label"].map(name => node.getAttribute(name))
      )
    ]));
  }

  function useRenderedScreen(name) {
    selector = watchedContent[name] || null;
    baseline = snapshot();
    check();
  }

  function translationSignal() {
    const changedText = snapshot() !== baseline;
    const changedLanguage = Boolean(root.lang && !/^en(?:-|$)/i.test(root.lang));
    const browserMarker = translationClasses.some(name =>
      root.classList.contains(name) || document.body.classList.contains(name)
    );
    if (browserMarker || (changedText && changedLanguage)) return "confirmed";
    if (changedLanguage || changedText) return "suspected";
    return null;
  }

  function check() {
    if (!startedAt || completedAt) return true;
    const signal = translationSignal();
    if (signal !== lastSignal) {
      if (signal === "confirmed") counts.confirmedTranslationEvents += 1;
      if (signal === "suspected" && !paused) counts.suspectedTranslationEvents += 1;
      lastSignal = signal;
    }
    if (signal === "confirmed" && !paused) {
      paused = true;
      counts.translationWarnings += 1;
      recheckStatus.textContent = "";
      if (nativeDialog) {
        warning.showModal();
      } else {
        previousFocus = document.activeElement;
        shell.setAttribute("aria-hidden", "true");
        warning.classList.add("translation-warning-fallback");
        warning.setAttribute("open", "");
        recheckButton.focus();
      }
    }
    return !paused;
  }

  function advanceWhenClear(advance) {
    if (check()) advance();
    else deferredAdvance = advance;
  }

  function closeWarning() {
    if (nativeDialog) {
      warning.close();
    } else {
      warning.removeAttribute("open");
      shell.removeAttribute("aria-hidden");
      previousFocus?.focus();
      previousFocus = null;
    }
  }

  warning.addEventListener("cancel", event => event.preventDefault());
  warning.addEventListener("keydown", event => {
    if (!nativeDialog && event.key === "Tab") event.preventDefault();
  });
  recheckButton.addEventListener("click", () => {
    check();
    if (translationSignal()) {
      recheckStatus.textContent =
        "The original English has not been restored. Check your browser’s translation menu and try again.";
      return;
    }
    paused = false;
    closeWarning();
    const advance = deferredAdvance;
    deferredAdvance = null;
    if (advance) advance();
  });

  new MutationObserver(check).observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["lang", "class", "alt", "placeholder", "aria-label"]
  });
  for (const type of ["click", "beforeinput"]) {
    shell.addEventListener(type, event => {
      if (check()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
  }

  document.addEventListener("visibilitychange", trackVisibility);
  document.addEventListener("copy", event => {
    if (event.target.closest?.("input, textarea, [contenteditable]")) return;
    if (!startedAt || completedAt) return;
    const selection = window.getSelection();
    const screen = shell.querySelector(".screen.active");
    if (!screen || !selection || selection.isCollapsed) return;
    const protectedNodes = screen.querySelectorAll("[data-assessment-copy]");
    const intersects = Array.from(protectedNodes).some(node =>
      Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index))
        .some(range => range.intersectsNode(node))
    );
    if (intersects) {
      counts.copyAttempts += 1;
      event.preventDefault();
    }
  });

  function start() {
    if (startedAt) return;
    startedAt = new Date().toISOString();
    startedTick = performance.now();
    trackVisibility();
    check();
  }

  function recordWritingPaste() {
    if (startedAt && !completedAt) counts.writingPasteAttempts += 1;
  }

  function complete() {
    if (completion) return completion;
    finishAwayPeriod();
    completedAt = new Date().toISOString();
    const significantAttempts = counts.copyAttempts + counts.writingPasteAttempts;
    let status = "No concerns detected";
    if (counts.confirmedTranslationEvents ||
        significantAttempts >= rules.significantAttemptsForTeacherReview) {
      status = "Teacher review required";
    } else if (counts.suspectedTranslationEvents || significantAttempts ||
        counts.tabSwitches >= rules.tabSwitchesForReview ||
        counts.awayMilliseconds >= rules.awayMillisecondsForReview) {
      status = "Review recommended";
    }
    completion = {
      version: 1,
      status,
      startedAt,
      completedAt,
      durationMilliseconds: Math.round(performance.now() - startedTick),
      ...counts
    };
    return completion;
  }

  reset();
  return { reset, start, check, useRenderedScreen, advanceWhenClear, recordWritingPaste, complete };
})();
