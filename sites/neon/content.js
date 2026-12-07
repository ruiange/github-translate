(() => {
  "use strict";

  const STORAGE_KEY = "neonConsoleZhEnabled";
  const INITIAL_TRANSLATION_DELAY_MS = 700;
  const bundle = globalThis.__NEON_CONSOLE_ZH_DICTIONARY__;
  const dictionary = bundle?.exact;

  if (!dictionary) {
    return;
  }

  const contextual = bundle.contextual ?? {};
  const templates = Array.isArray(bundle.templates) ? bundle.templates : [];
  const navigationKeys = new Set(contextual.navigation ?? []);
  const actionKeys = new Set(contextual.action ?? []);
  const statusKeys = new Set(contextual.status ?? []);
  const fieldKeys = new Set(contextual.field ?? []);
  const badgeKeys = new Set(contextual.badge ?? []);
  const translatableAttributes = Object.freeze(["placeholder", "title", "aria-label"]);
  const translatableAttributeSelector = translatableAttributes
    .map((attribute) => `[${attribute}]`)
    .join(",");

  /**
   * Neon 会把固定 UI 与项目、分支、数据库、SQL、查询结果和连接信息混排。
   * 用户内容保护优先：边界不明确时宁可保留英文，也不改写业务数据。
   */
  const userContentSelector = [
    "[data-neon-translate='off']",
    "[data-testid*='organization-switcher' i]",
    "[data-testid*='project-switcher' i]",
    "[data-testid*='branch-switcher' i]",
    "[data-testid*='database-switcher' i]",
    "[data-testid*='role-switcher' i]",
    "[data-testid*='connection-string' i]",
    "[data-testid*='sql-editor' i]",
    "[data-testid*='query-editor' i]",
    "[data-testid*='query-result' i]",
    "[data-testid*='table-data' i]",
    "[data-testid*='log-viewer' i]",
    "[aria-label='Branch']",
    "select",
    "tbody",
    "[role='rowgroup'] [role='row']",
    "[role='gridcell']",
    "[role='tree']",
    "[role='treeitem']",
    "[aria-label*='account menu button' i]",
    "a[href^='postgres://' i]",
    "a[href^='postgresql://' i]",
    "[class*='connection-string' i]",
    "[class*='query-editor' i]",
    "[class*='query-result' i]",
    "[class*='table-data' i]",
    "[class*='log-viewer' i]",
    ".monaco-editor",
    ".cm-editor",
    ".CodeMirror",
    ".ace_editor",
    ".xterm",
    ".terminal"
  ].join(",");

  const hardIgnoredTextSelector = [
    "script", "style", "noscript", "template", "svg", "canvas", "iframe",
    "code", "pre", "kbd", "samp", "input", "textarea", "select", "option",
    "[contenteditable]:not([contenteditable='false' i])", "[role='textbox']", "[role='log']"
  ].join(",");

  const hardIgnoredAttributeSelector = [
    "script", "style", "noscript", "template", "code", "pre", "kbd", "samp",
    "select", "option", "[contenteditable]:not([contenteditable='false' i])", "[role='log']"
  ].join(",");

  const translationRecords = new WeakMap();
  const attributeRecords = new WeakMap();
  const connectedTranslatedNodes = new Set();
  const connectedTranslatedElements = new Set();
  const pendingRoots = new Set();
  let enabled = false;
  let preferredEnabled = false;
  let preferenceLoaded = false;
  let flushHandle = null;
  let startupHandle = null;
  let observer = null;

  const normalizeText = (value) => value.replace(/\s+/gu, " ").trim();

  function isUserContentElement(element) {
    return Boolean(element?.closest?.(userContentSelector));
  }

  function isNavigationContext(element) {
    return Boolean(element.closest([
      "nav", "aside", "[role='navigation']", "[role='menu']", "[role='menuitem']",
      "[role='tablist']", "[role='tab']", "[data-testid*='nav' i]", "[class*='navigation' i]"
    ].join(",")));
  }

  function isActionContext(element) {
    return Boolean(element.closest([
      "button", "summary", "[role='button']", "[role='menuitem']", "[role='toolbar']",
      "[role='link']", "input[type='search']", "[role='searchbox']",
      "[class*='action' i]", "[class*='footer' i]"
    ].join(",")));
  }

  function isStatusContext(element) {
    return Boolean(element.closest([
      "[role='status']", "[role='alert']", "[aria-live]", "[data-testid*='status' i]",
      "[data-testid*='state' i]", "[data-testid*='badge' i]", "[class*='status' i]",
      "[class*='badge' i]", "[class*='pill' i]", "[class*='chip' i]"
    ].join(",")));
  }

  function isFieldContext(element) {
    return Boolean(element.closest([
      "label", "legend", "dt", "th", "[role='columnheader']",
      "[data-testid*='field-label' i]", "[data-testid*='form-label' i]",
      "[class*='field-label' i]", "[class*='form-label' i]"
    ].join(",")));
  }

  function isBadgeContext(element) {
    return Boolean(element.closest([
      "[role='status']", "[data-testid*='badge' i]", "[data-testid*='status' i]",
      "[class*='badge' i]", "[class*='pill' i]", "[class*='chip' i]"
    ].join(",")));
  }

  function isApprovedUiText(element, sourceText) {
    let restricted = false;
    let approved = false;

    if (navigationKeys.has(sourceText)) {
      restricted = true;
      approved ||= isNavigationContext(element);
    }
    if (actionKeys.has(sourceText)) {
      restricted = true;
      approved ||= isActionContext(element);
    }
    if (statusKeys.has(sourceText)) {
      restricted = true;
      approved ||= isStatusContext(element);
    }
    if (fieldKeys.has(sourceText)) {
      restricted = true;
      approved ||= isFieldContext(element);
    }
    if (badgeKeys.has(sourceText)) {
      restricted = true;
      approved ||= isBadgeContext(element);
    }

    return !restricted || approved;
  }

  function isTemplateContext(element, context) {
    if (context === "heading") {
      return Boolean(element.closest("h1, h2, h3, h4, [role='heading']"));
    }
    if (context === "status") {
      return isStatusContext(element);
    }
    return false;
  }

  function resolveTranslation(element, sourceText) {
    if (Object.prototype.hasOwnProperty.call(dictionary, sourceText)) {
      const translated = dictionary[sourceText];
      if (translated && translated !== sourceText && isApprovedUiText(element, sourceText)) {
        return translated;
      }
    }

    for (const template of templates) {
      if (!(template?.pattern instanceof RegExp) || !template.replacement) {
        continue;
      }
      if (!isTemplateContext(element, template.context)) {
        continue;
      }
      const translated = sourceText.replace(template.pattern, template.replacement);
      if (translated !== sourceText) {
        return translated;
      }
    }

    return "";
  }

  function withOriginalSpacing(original, translated) {
    const leading = original.match(/^\s*/u)?.[0] ?? "";
    const trailing = original.match(/\s*$/u)?.[0] ?? "";
    return `${leading}${translated}${trailing}`;
  }

  function shouldIgnoreTextNode(node) {
    const parent = node.parentElement;
    return !parent || parent.isContentEditable ||
      Boolean(parent.closest(hardIgnoredTextSelector)) || isUserContentElement(parent);
  }

  function shouldIgnoreAttribute(element, attributeName) {
    if (!element.isConnected || isUserContentElement(element)) {
      return true;
    }
    if (attributeName === "placeholder") {
      return !element.matches("input[placeholder], textarea[placeholder]");
    }
    return !element.hasAttribute(attributeName) ||
      Boolean(element.closest(hardIgnoredAttributeSelector)) ||
      Boolean(element.closest("[role='textbox']"));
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

  function getAttributeRecord(element, attributeName) {
    return attributeRecords.get(element)?.get(attributeName);
  }

  function setAttributeRecord(element, attributeName, record) {
    let records = attributeRecords.get(element);
    if (!records) {
      records = new Map();
      attributeRecords.set(element, records);
    }
    records.set(attributeName, record);
    connectedTranslatedElements.add(element);
  }

  function deleteAttributeRecord(element, attributeName) {
    const records = attributeRecords.get(element);
    if (!records) {
      return;
    }
    records.delete(attributeName);
    if (records.size === 0) {
      attributeRecords.delete(element);
      connectedTranslatedElements.delete(element);
    }
  }

  function restoreAttribute(element, attributeName) {
    const record = getAttributeRecord(element, attributeName);
    if (!record) {
      return;
    }
    if (element.getAttribute(attributeName) === record.translated) {
      element.setAttribute(attributeName, record.original);
    }
    deleteAttributeRecord(element, attributeName);
  }

  function isRecordValid(element, record) {
    const translated = resolveTranslation(element, record.source);
    return Boolean(translated && withOriginalSpacing(record.original, translated) === record.translated);
  }

  function translateTextNode(node) {
    if (!enabled || !node.isConnected) {
      return;
    }

    const current = node.nodeValue ?? "";
    const previous = translationRecords.get(node);
    const parent = node.parentElement;

    if (previous) {
      if (shouldIgnoreTextNode(node)) {
        restoreTextNode(node);
        return;
      }
      if (current === previous.translated && parent && isRecordValid(parent, previous)) {
        connectedTranslatedNodes.add(node);
        return;
      }
      if (current === previous.translated) {
        restoreTextNode(node);
        return;
      }
      translationRecords.delete(node);
      connectedTranslatedNodes.delete(node);
    }

    const sourceText = normalizeText(current);
    if (!sourceText || !parent || shouldIgnoreTextNode(node)) {
      return;
    }

    const translated = resolveTranslation(parent, sourceText);
    if (!translated) {
      return;
    }

    const nextValue = withOriginalSpacing(current, translated);
    translationRecords.set(node, { original: current, translated: nextValue, source: sourceText });
    connectedTranslatedNodes.add(node);
    node.nodeValue = nextValue;
  }

  function translateAttribute(element, attributeName) {
    if (!enabled || !element.isConnected) {
      return;
    }

    const previous = getAttributeRecord(element, attributeName);
    if (!element.hasAttribute(attributeName)) {
      if (previous) {
        deleteAttributeRecord(element, attributeName);
      }
      return;
    }

    const current = element.getAttribute(attributeName) ?? "";
    if (shouldIgnoreAttribute(element, attributeName)) {
      if (previous) {
        restoreAttribute(element, attributeName);
      }
      return;
    }

    if (previous) {
      if (current === previous.translated && isRecordValid(element, previous)) {
        connectedTranslatedElements.add(element);
        return;
      }
      if (current === previous.translated) {
        restoreAttribute(element, attributeName);
        return;
      }
      deleteAttributeRecord(element, attributeName);
    }

    const sourceText = normalizeText(current);
    if (!sourceText) {
      return;
    }
    const translated = resolveTranslation(element, sourceText);
    if (!translated) {
      return;
    }

    const nextValue = withOriginalSpacing(current, translated);
    setAttributeRecord(element, attributeName, {
      original: current,
      translated: nextValue,
      source: sourceText
    });
    element.setAttribute(attributeName, nextValue);
  }

  function translateElementAttributes(element) {
    for (const attributeName of translatableAttributes) {
      translateAttribute(element, attributeName);
    }
  }

  function restoreProtectedTranslations(root) {
    for (const node of [...connectedTranslatedNodes]) {
      if (!node.isConnected) {
        connectedTranslatedNodes.delete(node);
        continue;
      }
      if ((root === node || root.contains?.(node)) && shouldIgnoreTextNode(node)) {
        restoreTextNode(node);
      }
    }

    for (const element of [...connectedTranslatedElements]) {
      if (!element.isConnected) {
        connectedTranslatedElements.delete(element);
        continue;
      }
      if (root !== element && !root.contains?.(element)) {
        continue;
      }
      const records = attributeRecords.get(element);
      for (const attributeName of [...(records?.keys() ?? [])]) {
        if (shouldIgnoreAttribute(element, attributeName)) {
          restoreAttribute(element, attributeName);
        }
      }
    }
  }

  function translateAttributes(root) {
    if (root.nodeType === Node.ELEMENT_NODE) {
      translateElementAttributes(root);
      if (root.matches(hardIgnoredAttributeSelector) || isUserContentElement(root)) {
        return;
      }
    }

    if (typeof root.querySelectorAll !== "function") {
      return;
    }

    for (const element of root.querySelectorAll(translatableAttributeSelector)) {
      if (!element.closest(hardIgnoredAttributeSelector) && !isUserContentElement(element)) {
        translateElementAttributes(element);
      }
    }
  }

  function translateRoot(root) {
    if (!root?.isConnected) {
      return;
    }
    if (root.nodeType === Node.TEXT_NODE) {
      translateTextNode(root);
      return;
    }
    if (![Node.ELEMENT_NODE, Node.DOCUMENT_NODE, Node.DOCUMENT_FRAGMENT_NODE].includes(root.nodeType)) {
      return;
    }

    restoreProtectedTranslations(root);
    translateAttributes(root);

    if (root.nodeType === Node.ELEMENT_NODE &&
      (root.closest(hardIgnoredTextSelector) || isUserContentElement(root))) {
      return;
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          return node.matches(hardIgnoredTextSelector) || isUserContentElement(node)
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    while (walker.nextNode()) {
      if (walker.currentNode.nodeType === Node.TEXT_NODE) {
        translateTextNode(walker.currentNode);
      }
    }
  }

  function restoreAll() {
    for (const node of [...connectedTranslatedNodes]) {
      restoreTextNode(node);
    }
    for (const element of [...connectedTranslatedElements]) {
      const records = attributeRecords.get(element);
      for (const attributeName of [...(records?.keys() ?? [])]) {
        restoreAttribute(element, attributeName);
      }
    }
    pendingRoots.clear();
  }

  function flushPendingRoots() {
    flushHandle = null;
    if (!enabled) {
      pendingRoots.clear();
      return;
    }

    const roots = [...pendingRoots];
    pendingRoots.clear();
    for (const root of roots) {
      translateRoot(root);
    }
  }

  function scheduleFlush() {
    if (flushHandle !== null) {
      return;
    }
    if (typeof requestIdleCallback === "function") {
      flushHandle = requestIdleCallback(flushPendingRoots, { timeout: 180 });
    } else {
      flushHandle = window.setTimeout(flushPendingRoots, 40);
    }
  }

  function queueRoot(root) {
    if (!root || !enabled) {
      return;
    }
    pendingRoots.add(root.nodeType === Node.TEXT_NODE ? root : root);
    scheduleFlush();
  }

  function startObserver() {
    if (observer) {
      return;
    }
    observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "characterData") {
          queueRoot(mutation.target);
          continue;
        }
        if (mutation.type === "attributes") {
          queueRoot(mutation.target);
          continue;
        }
        for (const node of mutation.addedNodes) {
          queueRoot(node);
        }
      }
    });
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: translatableAttributes
    });
  }

  function applyPreference(nextEnabled) {
    preferredEnabled = nextEnabled;
    if (!preferenceLoaded) {
      return;
    }

    if (!nextEnabled) {
      enabled = false;
      if (startupHandle !== null) {
        window.clearTimeout(startupHandle);
        startupHandle = null;
      }
      restoreAll();
      return;
    }

    if (enabled || startupHandle !== null) {
      return;
    }
    startupHandle = window.setTimeout(() => {
      startupHandle = null;
      if (!preferredEnabled) {
        return;
      }
      enabled = true;
      translateRoot(document);
      startObserver();
    }, INITIAL_TRANSLATION_DELAY_MS);
  }

  observeTranslationPreference(STORAGE_KEY, false, {
    initial(value) {
      preferenceLoaded = true;
      applyPreference(value === undefined ? preferredEnabled : value === true);
    },
    change(value) { applyPreference(value === true); }
  });
})();
