(() => {
  "use strict";

  const STORAGE_KEY = "vercelZhEnabled";
  const INITIAL_TRANSLATION_DELAY_MS = 800;
  const dictionaryBundle = globalThis.__VERCEL_ZH_DICTIONARY__;
  const dictionary = dictionaryBundle?.exact;

  if (!dictionary) {
    return;
  }

  const ignoredSelector = [
    "script",
    "style",
    "noscript",
    "template",
    "svg",
    "canvas",
    "code",
    "pre",
    "kbd",
    "samp",
    "input",
    "textarea",
    "[contenteditable]:not([contenteditable='false' i])",
    "[role='textbox']",
    "[role='log']",
    "[data-vercel-translate='off']",
    "[data-testid='log' i]",
    "[data-testid='logs' i]",
    "[data-testid^='log-' i]",
    "[data-testid^='logs-' i]",
    "[data-testid$='-log' i]",
    "[data-testid$='-logs' i]",
    "[data-testid*='-log-' i]",
    "[data-testid*='-logs-' i]",
    "[data-testid*='build-log' i]",
    "[data-testid*='runtime-log' i]",
    "[data-testid*='terminal' i]",
    "[data-testid*='code-editor' i]",
    "[data-testid*='build-output' i]",
    "[data-testid*='runtime-output' i]",
    "[data-testid*='project-name' i]",
    "[data-testid*='project-title' i]",
    "[data-testid*='team-name' i]",
    "[data-testid*='repository-name' i]",
    "[data-testid*='repo-name' i]",
    "[data-testid*='branch-name' i]",
    "[data-testid*='commit-message' i]",
    "[data-testid*='domain-name' i]",
    "[data-testid*='environment-key' i]",
    "[data-testid*='environment-value' i]",
    "[data-testid*='env-key' i]",
    "[data-testid*='env-value' i]",
    "[class*='log-output' i]",
    "[class*='log-stream' i]",
    "[class*='build-output' i]",
    "[class*='runtime-log' i]",
    "[class*='terminal' i]",
    "[class*='geist-mono' i]",
    "[class*='font-mono' i]",
    ".monaco-editor",
    ".cm-editor",
    ".xterm"
  ].join(",");

  const approvedInlineBadges = new Set(["Beta"]);

  const sensitiveClassPattern =
    /(?:log-output|log-stream|build-output|runtime-log|terminal|geist-mono|font-mono|monaco-editor|cm-editor|xterm)/iu;

  const translationRecords = new WeakMap();
  const placeholderRecords = new WeakMap();
  const connectedTranslatedNodes = new Set();
  const connectedTranslatedPlaceholders = new Set();
  const pendingRoots = new Set();
  let enabled = false;
  let preferenceLoaded = false;
  let preferredEnabled = false;
  let flushHandle = null;
  let flushMode = null;
  let startupHandle = null;

  const normalizeText = (value) => value.replace(/\s+/gu, " ").trim();

  function isApprovedInlineBadge(node) {
    const parent = node.parentElement;

    if (!parent) {
      return false;
    }

    if (
      parent.closest(
        "[role='status'], [data-testid*='badge' i], [class*='badge' i]"
      )
    ) {
      return true;
    }

    if (parent.closest("nav, aside, [role='navigation']")) {
      return true;
    }

    const link = parent.closest("a[href]");

    if (!link) {
      return false;
    }

    try {
      const url = new URL(link.getAttribute("href") ?? "", window.location.origin);
      const segments = url.pathname.split("/").filter(Boolean);

      return url.origin === window.location.origin && segments.includes("~");
    } catch {
      return false;
    }
  }

  function isApprovedUiText(node, sourceText) {
    if (approvedInlineBadges.has(sourceText)) {
      return isApprovedInlineBadge(node);
    }

    return true;
  }

  function shouldIgnorePlaceholder(element) {
    return Boolean(
      element.closest("[data-vercel-translate='off']") ||
      element.closest(
        "[data-testid*='environment-value' i], [data-testid*='env-value' i]"
      )
    );
  }

  function translatePlaceholder(element) {
    if (
      !enabled ||
      !element.isConnected ||
      !element.matches("input[placeholder], textarea[placeholder]")
    ) {
      return;
    }

    const previousRecord = placeholderRecords.get(element);
    const currentValue = element.getAttribute("placeholder") ?? "";

    if (shouldIgnorePlaceholder(element)) {
      restorePlaceholder(element);
      return;
    }

    if (previousRecord) {
      if (currentValue === previousRecord.translated) {
        connectedTranslatedPlaceholders.add(element);
        return;
      }

      placeholderRecords.delete(element);
      connectedTranslatedPlaceholders.delete(element);
    }

    const sourceText = normalizeText(currentValue);

    if (!sourceText || !Object.prototype.hasOwnProperty.call(dictionary, sourceText)) {
      return;
    }

    const translatedText = dictionary[sourceText];

    if (!translatedText || translatedText === sourceText) {
      return;
    }

    placeholderRecords.set(element, {
      original: currentValue,
      translated: translatedText
    });
    connectedTranslatedPlaceholders.add(element);
    element.setAttribute("placeholder", translatedText);
  }

  function translatePlaceholders(root) {
    if (root.nodeType !== Node.ELEMENT_NODE) {
      return;
    }

    translatePlaceholder(root);

    for (const element of root.querySelectorAll("input[placeholder], textarea[placeholder]")) {
      translatePlaceholder(element);
    }
  }

  function shouldIgnore(node) {
    const parent = node.parentElement;

    return (
      !parent ||
      parent.isContentEditable ||
      Boolean(parent.closest(ignoredSelector))
    );
  }

  function withOriginalSpacing(original, translated) {
    const leadingWhitespace = original.match(/^\s*/u)?.[0] ?? "";
    const trailingWhitespace = original.match(/\s*$/u)?.[0] ?? "";

    return `${leadingWhitespace}${translated}${trailingWhitespace}`;
  }

  function translateTextNode(node) {
    if (!enabled || !node.isConnected) {
      return;
    }

    const currentValue = node.nodeValue ?? "";
    const previousRecord = translationRecords.get(node);

    if (shouldIgnore(node)) {
      if (previousRecord) {
        restoreTextNode(node);
      }

      return;
    }

    if (previousRecord) {
      if (currentValue === previousRecord.translated) {
        connectedTranslatedNodes.add(node);
        return;
      }

      translationRecords.delete(node);
      connectedTranslatedNodes.delete(node);
    }

    const sourceText = normalizeText(currentValue);

    if (
      !sourceText ||
      !Object.prototype.hasOwnProperty.call(dictionary, sourceText)
    ) {
      return;
    }

    const translatedText = dictionary[sourceText];

    if (
      !translatedText ||
      sourceText === translatedText ||
      !isApprovedUiText(node, sourceText)
    ) {
      return;
    }

    const nextValue = withOriginalSpacing(currentValue, translatedText);

    translationRecords.set(node, {
      original: currentValue,
      translated: nextValue
    });
    connectedTranslatedNodes.add(node);
    node.nodeValue = nextValue;
  }

  function translateRoot(root) {
    if (!root?.isConnected) {
      return;
    }

    if (root.nodeType === Node.TEXT_NODE) {
      translateTextNode(root);
      return;
    }

    translatePlaceholders(root);

    if (
      root.nodeType === Node.ELEMENT_NODE &&
      root.closest(ignoredSelector)
    ) {
      restoreTextRoot(root);
      return;
    }

    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          return shouldIgnore(node)
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    while (walker.nextNode()) {
      translateTextNode(walker.currentNode);
    }
  }

  function restoreTextNode(node) {
    const record = translationRecords.get(node);

    if (!record) {
      return;
    }

    if (node.nodeValue === record.translated) {
      node.nodeValue = record.original;
    }

    translationRecords.delete(node);
    connectedTranslatedNodes.delete(node);
  }

  function restorePlaceholder(element) {
    const record = placeholderRecords.get(element);

    if (!record) {
      return;
    }

    if (element.getAttribute("placeholder") === record.translated) {
      element.setAttribute("placeholder", record.original);
    }

    placeholderRecords.delete(element);
    connectedTranslatedPlaceholders.delete(element);
  }

  function restoreTextRoot(root) {
    if (!root?.isConnected) {
      return;
    }

    if (root.nodeType === Node.TEXT_NODE) {
      restoreTextNode(root);
      return;
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

    while (walker.nextNode()) {
      restoreTextNode(walker.currentNode);
    }
  }

  function restoreRoot(root) {
    restoreTextRoot(root);

    if (root?.nodeType !== Node.ELEMENT_NODE) {
      return;
    }

    restorePlaceholder(root);

    for (const element of root.querySelectorAll("input[placeholder], textarea[placeholder]")) {
      restorePlaceholder(element);
    }
  }

  function pruneDetachedNodes() {
    for (const node of connectedTranslatedNodes) {
      if (!node.isConnected) {
        connectedTranslatedNodes.delete(node);
      }
    }

    for (const element of connectedTranslatedPlaceholders) {
      if (!element.isConnected) {
        connectedTranslatedPlaceholders.delete(element);
      }
    }
  }

  function flushPendingRoots() {
    flushHandle = null;
    flushMode = null;

    if (!enabled) {
      pendingRoots.clear();
      pruneDetachedNodes();
      return;
    }

    const roots = Array.from(pendingRoots);
    pendingRoots.clear();

    for (const root of roots) {
      translateRoot(root);
    }

    pruneDetachedNodes();
  }

  function scheduleFlush() {
    if (flushHandle !== null) {
      return;
    }

    if (typeof window.requestIdleCallback === "function") {
      flushMode = "idle";
      flushHandle = window.requestIdleCallback(flushPendingRoots, {
        timeout: 160
      });
      return;
    }

    flushMode = "timeout";
    flushHandle = window.setTimeout(flushPendingRoots, 60);
  }

  function cancelScheduledFlush() {
    if (flushHandle === null) {
      return;
    }

    if (flushMode === "idle" && typeof window.cancelIdleCallback === "function") {
      window.cancelIdleCallback(flushHandle);
    } else {
      window.clearTimeout(flushHandle);
    }

    flushHandle = null;
    flushMode = null;
  }

  function queueRoot(root) {
    if (!enabled || !root) {
      return;
    }

    for (const pendingRoot of pendingRoots) {
      if (pendingRoot === root || pendingRoot.contains?.(root)) {
        return;
      }

      if (root.contains?.(pendingRoot)) {
        pendingRoots.delete(pendingRoot);
      }
    }

    pendingRoots.add(root);
    scheduleFlush();
  }

  function restoreOriginalText() {
    for (const node of connectedTranslatedNodes) {
      if (node.isConnected) {
        restoreTextNode(node);
      }
    }

    connectedTranslatedNodes.clear();

    for (const element of connectedTranslatedPlaceholders) {
      if (element.isConnected) {
        restorePlaceholder(element);
      }
    }

    connectedTranslatedPlaceholders.clear();
  }

  function setEnabled(nextEnabled) {
    const shouldEnable = nextEnabled !== false;

    document.documentElement.setAttribute(
      "data-vercel-zh-enabled",
      shouldEnable ? "true" : "false"
    );
    document.documentElement.setAttribute(
      "data-vercel-zh-version",
      dictionaryBundle.version
    );

    if (enabled === shouldEnable) {
      if (shouldEnable) {
        queueRoot(document.body);
      }
      return;
    }

    enabled = shouldEnable;
    pendingRoots.clear();
    cancelScheduledFlush();

    if (enabled) {
      queueRoot(document.body);
    } else {
      restoreOriginalText();
    }
  }

  const observer = new MutationObserver((mutations) => {
    if (!preferenceLoaded) {
      return;
    }

    let shouldPrune = false;

    for (const mutation of mutations) {
      if (mutation.type === "attributes") {
        if (mutation.attributeName === "placeholder") {
          const record = placeholderRecords.get(mutation.target);

          if (
            record &&
            mutation.target.getAttribute("placeholder") === record.translated
          ) {
            continue;
          }

          if (enabled) {
            queueRoot(mutation.target);
          } else {
            restorePlaceholder(mutation.target);
          }

          continue;
        }

        if (mutation.target.closest(ignoredSelector)) {
          restoreRoot(mutation.target);
        } else if (
          enabled &&
          (
            mutation.attributeName !== "class" ||
            sensitiveClassPattern.test(mutation.oldValue ?? "")
          )
        ) {
          queueRoot(mutation.target);
        }

        continue;
      }

      if (mutation.type === "characterData") {
        const record = translationRecords.get(mutation.target);

        if (record && mutation.target.nodeValue === record.translated) {
          continue;
        }

        if (enabled) {
          queueRoot(mutation.target);
        } else {
          restoreTextNode(mutation.target);
        }

        continue;
      }

      if (mutation.removedNodes.length > 0) {
        shouldPrune = true;
      }

      for (const node of mutation.addedNodes) {
        if (enabled) {
          queueRoot(node);
        } else {
          restoreRoot(node);
        }
      }
    }

    if (shouldPrune) {
      scheduleFlush();
    }
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      "contenteditable",
      "class",
      "data-vercel-translate",
      "data-testid",
      "role",
      "placeholder"
    ],
    attributeOldValue: true
  });

  observeTranslationPreference(STORAGE_KEY, false, {
    initial(value) {
      if (value !== undefined) preferredEnabled = value === true;
      const startTranslation = () => {
        startupHandle = window.setTimeout(() => {
          startupHandle = null;
          preferenceLoaded = true;
          setEnabled(preferredEnabled);
        }, INITIAL_TRANSLATION_DELAY_MS);
      };
      if (document.readyState === "complete") startTranslation();
      else window.addEventListener("load", startTranslation, { once: true });
    },
    change(value) {
      preferredEnabled = value === true;
      if (preferenceLoaded) setEnabled(preferredEnabled);
    }
  });
})();
