(() => {
  "use strict";

  const STORAGE_KEY = "mongodbAtlasZhEnabled";
  const INITIAL_TRANSLATION_DELAY_MS = 800;
  const dictionaryBundle = globalThis.__MONGODB_ATLAS_ZH_DICTIONARY__;
  const dictionary = dictionaryBundle?.exact;

  if (!dictionary) {
    return;
  }

  const contextual = dictionaryBundle.contextual ?? {};
  const templates = Array.isArray(dictionaryBundle.templates)
    ? dictionaryBundle.templates
    : [];
  const navigationKeys = new Set(contextual.navigation ?? []);
  const actionKeys = new Set(contextual.action ?? []);
  const statusKeys = new Set(contextual.status ?? []);
  const fieldKeys = new Set(contextual.field ?? []);
  const badgeKeys = new Set(contextual.badge ?? []);
  const fixedSectionHeadingKeys = new Set([
    "Clusters",
    "Database",
    "Backup",
    "Services",
    "Migration",
    "Visualization",
    "Security",
    "Settings"
  ]);
  const footerNavigationKeys = new Set([
    "Status",
    "Terms",
    "Privacy",
    "Atlas Blog",
    "Contact Sales"
  ]);
  const footerNavigationHrefParts = Object.freeze({
    "Status": ["status.mongodb.com"],
    "Terms": ["/links/terms-of-service"],
    "Privacy": ["/links/privacy-policy"],
    "Atlas Blog": ["mongodb.com/blog"],
    "Contact Sales": ["/company/contact", "contact-sales"]
  });
  const activityStatusKeys = new Set([
    "INFO",
    "AUDIT",
    "MODIFIED",
    "System"
  ]);
  const securityStatusKeys = new Set([
    "Active",
    "Inactive",
    "Pending"
  ]);
  const activityCategoryKeys = new Set([
    "Clusters",
    "Backup"
  ]);
  const activityFieldKeys = new Set([
    "User"
  ]);
  const translatableAttributes = Object.freeze([
    "placeholder",
    "title",
    "aria-label"
  ]);
  const translatableAttributeSelector = translatableAttributes
    .map((attributeName) => `[${attributeName}]`)
    .join(",");

  /**
   * Atlas 会把固定界面、资源名称、数据库内容与命令混排。
   * 这里优先保护用户和数据库内容，宁可少翻译少量按钮，也不改业务数据。
   */
  const userContentSelector = [
    "[data-mongodb-translate='off']",
    "[data-testid='lg-cloud_nav-top_nav-resource_nav-active_segment-trigger']",
    "[data-testid*='resource_nav-active_segment-trigger' i]",
    "[data-testid='lg-cloud_nav-top_nav-resource_nav-segment-button']",
    "[data-testid*='resource_nav-segment-button' i]",
    "[data-testid*='resource_nav' i] [role='option']",
    "[data-testid*='resource-picker' i]",
    "[data-testid*='organization-picker' i]",
    "[data-testid*='project-picker' i]",
    "[data-testid*='cluster-picker' i]",
    "[data-testid='projectName']",
    "[data-testid='organizationName']",
    "[data-testid='clusterName']",
    "[data-testid='databaseName']",
    "[data-testid='collectionName']",
    "[data-testid='username']",
    "[data-testid*='project-name-value' i]",
    "[data-testid*='organization-name-value' i]",
    "[data-testid*='cluster-name-value' i]",
    "[data-testid*='database-name-value' i]",
    "[data-testid*='collection-name-value' i]",
    "[data-testid*='username-value' i]",
    "[data-testid*='projectname' i]",
    "[data-testid*='organizationname' i]",
    "[data-testid*='clustername' i]",
    "[data-testid*='databasename' i]",
    "[data-testid*='collectionname' i]",
    "[data-testid*='username' i]",
    "[data-testid*='tag-value' i]",
    "[data-testid*='connection-string' i]",
    "[data-testid*='code-editor' i]",
    "[data-testid*='query-editor' i]",
    "[data-testid*='json-view' i]",
    "[data-testid*='document-view' i]",
    "[data-testid*='command-line' i]",
    "[data-testid*='copy-button' i]",
    "[data-testid='initiated-by-cell']",
    "button[aria-label*='Copy' i]",
    "a[href*='#/clusters/detail/' i]",
    "a[href*='#/metrics/host/' i]",
    "a[href^='mongodb://' i]",
    "a[href^='mongodb+srv://' i]",
    ".item-name",
    ".event-description .muted",
    ".namespace",
    ".database-name",
    ".collection-name",
    ".cluster-name",
    ".hostname",
    ".connection-string",
    ".tag-value",
    ".monaco-editor",
    ".cm-editor",
    ".CodeMirror",
    ".ace_editor",
    ".xterm",
    ".terminal",
    "[class*='json-view' i]",
    "[class*='document-view' i]",
    "[class*='query-editor' i]",
    "[class*='code-editor' i]"
  ].join(",");

  const hardIgnoredTextSelector = [
    "script",
    "style",
    "noscript",
    "template",
    "svg",
    "canvas",
    "iframe",
    "code",
    "pre",
    "kbd",
    "samp",
    "input",
    "textarea",
    "select",
    "option",
    "[contenteditable]:not([contenteditable='false' i])",
    "[role='textbox']",
    "[role='log']"
  ].join(",");

  const hardIgnoredAttributeSelector = [
    "script",
    "style",
    "noscript",
    "template",
    "code",
    "pre",
    "kbd",
    "samp",
    "select",
    "option",
    "[contenteditable]:not([contenteditable='false' i])",
    "[role='log']"
  ].join(",");

  const translationRecords = new WeakMap();
  const attributeRecords = new WeakMap();
  const connectedTranslatedNodes = new Set();
  const connectedTranslatedAttributeElements = new Set();
  const pendingRoots = new Set();
  let enabled = false;
  let preferenceLoaded = false;
  let preferredEnabled = false;
  let flushHandle = null;
  let flushMode = null;
  let startupHandle = null;

  const normalizeText = (value) => value.replace(/\s+/gu, " ").trim();

  function isDataExplorerRoute() {
    return /^#\/explorer(?:\/|$)/iu.test(window.location.hash);
  }

  function isOverviewRoute() {
    return /^#\/overview(?:\/|$)/iu.test(window.location.hash);
  }

  function isClustersRoute() {
    return /^#\/clusters(?:\/|$)/iu.test(window.location.hash);
  }

  function isSettingsRoute() {
    return /^#\/settings(?:\/|$)/iu.test(window.location.hash);
  }

  function isSecurityDataRoute() {
    return /^#\/(?:security|access)(?:\/|$)/iu.test(window.location.hash);
  }

  function isProtectedSecurityTableValue(element) {
    const cell = element.closest("table tbody td, table tbody [role='cell']");

    if (!cell) {
      return false;
    }

    const row = cell.parentElement;
    const cellIndex = row
      ? Array.prototype.indexOf.call(row.children, cell)
      : -1;
    const cellCount = row?.children.length ?? 0;
    const hash = window.location.hash;

    if (/^#\/security\/database\/users(?:\/|$)/iu.test(hash)) {
      return [0, 1, 3, 4].includes(cellIndex);
    }

    if (/^#\/security\/network\/accessList(?:\/|$)/iu.test(hash)) {
      return cellIndex === 0 || cellIndex === 1;
    }

    if (
      /^#\/(?:security\/database\/roles|access\/users)(?:\/|$)/iu.test(hash)
    ) {
      return cellIndex >= 0 && cellIndex < cellCount - 1;
    }

    return true;
  }

  function isActivityRoute() {
    return /^#\/activity(?:\/|$)/iu.test(window.location.hash);
  }

  function isRouteSpecificUserContent(element) {
    if (!element) {
      return false;
    }

    if (isDataExplorerRoute()) {
      return Boolean(
        element.closest(
          [
            "[role='tree']",
            "[role='treeitem']",
            "[role='grid']",
            "[role='gridcell']",
            "[role='table']",
            "[role='row']",
            "table",
            "[aria-label='Workspace Tabs' i] [role='tab']",
            "[data-testid*='document' i]",
            "[data-testid*='query' i]",
            "[data-testid*='pipeline' i]",
            "[data-testid*='sample-value' i]",
            "[data-testid*='field-value' i]",
            "[data-testid*='field-name' i]",
            "[data-testid*='index-name' i]",
            "[data-testid*='collection' i] [role='option']",
            "[data-testid*='database' i] [role='option']"
          ].join(",")
        )
      );
    }

    if (isOverviewRoute()) {
      const applicationValue = element.closest(
        "[data-testid='app-client-development-module'] p"
      );

      if (
        applicationValue &&
        !applicationValue.closest("button, a, [role='button']")
      ) {
        return true;
      }

      return Boolean(
        element.closest(
          "[data-testid='lg-tabs-tab_list']:not([aria-label]) [role='tab']"
        )
      );
    }

    if (isSecurityDataRoute()) {
      return isProtectedSecurityTableValue(element);
    }

    return false;
  }

  function isUserContentElement(element) {
    return Boolean(
      element?.closest?.(userContentSelector) ||
      isRouteSpecificUserContent(element)
    );
  }

  function isNavigationContext(element, sourceText) {
    if (
      isActivityRoute() &&
      activityCategoryKeys.has(sourceText) &&
      element.closest("td, [role='cell']")
    ) {
      return true;
    }

    if (
      fixedSectionHeadingKeys.has(sourceText) &&
      element.closest("[data-testid='lg-canvas_header-page_title']")
    ) {
      return true;
    }

    if (footerNavigationKeys.has(sourceText)) {
      if (element.closest("footer")) {
        return true;
      }

      const link = element.closest("a[href]");
      const href = link?.getAttribute("href") ?? "";
      const approvedHrefParts = footerNavigationHrefParts[sourceText] ?? [];

      if (approvedHrefParts.some((part) => href.includes(part))) {
        return true;
      }
    }

    return Boolean(
      element.closest(
        [
          "nav",
          "aside",
          "[role='navigation']",
          "[role='menu']",
          "[role='menuitem']",
          "[role='tablist']",
          "[role='tab']",
          "[data-testid*='nav' i]",
          "[class*='navigation' i]"
        ].join(",")
      )
    );
  }

  function isActionContext(element) {
    if (
      element.closest(
        [
          "button",
          "summary",
          "[role='button']",
          "[role='menuitem']",
          "[role='toolbar']",
          "input[type='search']",
          "[role='searchbox']"
        ].join(",")
      )
    ) {
      return true;
    }

    const link = element.closest("a[href]");

    if (!link) {
      return false;
    }

    return (
      link.getAttribute("href")?.startsWith("#") ||
      Boolean(
        link.closest(
          "[role='dialog'], [role='toolbar'], [class*='footer' i], [class*='action' i]"
        )
      )
    );
  }

  function getSiblingIndex(element, minimumSiblingCount = 4) {
    const parent = element.parentElement;

    if (!parent || parent.children.length < minimumSiblingCount) {
      return -1;
    }

    return Array.prototype.indexOf.call(parent.children, element);
  }

  function isClusterSummaryFieldContext(element) {
    const index = getSiblingIndex(element, 8);

    return (
      isClustersRoute() &&
      Boolean(element.closest("main")) &&
      Boolean(element.closest("[data-testid='cluster-redesign-detail']")) &&
      !element.closest("nav, [role='navigation']") &&
      index >= 0 &&
      index % 2 === 0
    );
  }

  function isClusterSummaryStatusContext(element) {
    const index = getSiblingIndex(element, 8);

    return (
      isClustersRoute() &&
      Boolean(element.closest("main")) &&
      Boolean(element.closest("[data-testid='cluster-redesign-detail']")) &&
      !element.closest("nav, [role='navigation']") &&
      index > 0 &&
      index % 2 === 1
    );
  }

  function isStatusContext(element, sourceText) {
    if (
      isActivityRoute() &&
      activityStatusKeys.has(sourceText) &&
      element.closest("td, [role='cell']")
    ) {
      return true;
    }

    if (
      isSecurityDataRoute() &&
      securityStatusKeys.has(sourceText) &&
      element.closest("table tbody td, table tbody [role='cell']")
    ) {
      return true;
    }

    if (
      element.closest("[data-testid='system-status']") ||
      isClusterSummaryStatusContext(element)
    ) {
      return true;
    }

    if (
      sourceText === "Free" &&
      isClustersRoute() &&
      element.closest("[data-testid='cluster-redesign-detail']") &&
      !isUserContentElement(element)
    ) {
      return true;
    }

    if (
      (sourceText === "New" || sourceText === "Preview") &&
      isSettingsRoute() &&
      element.closest("main")
    ) {
      return true;
    }

    return Boolean(
      element.closest(
        [
          "[role='status']",
          "[role='alert']",
          "[aria-live]",
          "[data-testid*='status' i]",
          "[data-testid*='state' i]",
          "[data-testid*='badge' i]",
          "[class*='status' i]",
          "[class*='badge' i]",
          "[class*='pill' i]",
          "[class*='chip' i]"
        ].join(",")
      )
    );
  }

  function isBadgeContext(element) {
    return Boolean(
      element.closest(
        [
          "[role='status']",
          "[data-testid*='badge' i]",
          "[data-testid*='status' i]",
          "[class*='badge' i]",
          "[class*='pill' i]",
          "[class*='chip' i]"
        ].join(",")
      )
    );
  }

  function isFieldContext(element, sourceText = "") {
    if (
      isActivityRoute() &&
      activityFieldKeys.has(sourceText) &&
      element.closest("td, [role='cell']")
    ) {
      return true;
    }

    return (
      isClusterSummaryFieldContext(element) ||
      Boolean(
        element.closest(
          [
            "label",
            "legend",
            "dt",
            "th",
            "[role='columnheader']",
            "[data-testid*='field-label' i]",
            "[data-testid*='form-label' i]",
            "[class*='field-label' i]",
            "[class*='form-label' i]"
          ].join(",")
        )
      )
    );
  }

  function isApprovedUiText(element, sourceText) {
    let restricted = false;
    let approved = false;

    if (navigationKeys.has(sourceText)) {
      restricted = true;
      approved ||= isNavigationContext(element, sourceText);
    }

    if (actionKeys.has(sourceText)) {
      restricted = true;
      approved ||= isActionContext(element);
    }

    if (statusKeys.has(sourceText)) {
      restricted = true;
      approved ||= isStatusContext(element, sourceText);
    }

    if (fieldKeys.has(sourceText)) {
      restricted = true;
      approved ||= isFieldContext(element, sourceText);
    }

    if (badgeKeys.has(sourceText)) {
      restricted = true;
      approved ||= isBadgeContext(element);
    }

    return !restricted || approved;
  }

  function isTemplateContext(element, context) {
    switch (context) {
      case "projectHeading":
        return (
          isOverviewRoute() &&
          Boolean(element.closest("h1, h2, h3, [role='heading']"))
        );
      case "connectionHeading":
        return Boolean(
          element.closest(
            "[role='dialog'] h1, [role='dialog'] h2, [role='dialog'] h3, [role='dialog'] [role='heading']"
          )
        );
      case "tab":
        return Boolean(element.closest("[role='tab']"));
      case "field":
        return isFieldContext(element);
      case "activityCell":
        return (
          isActivityRoute() &&
          Boolean(element.closest("td, [role='cell']"))
        );
      case "action":
        return isActionContext(element);
      case "pagination":
        return (
          isActivityRoute() ||
          Boolean(
            element.closest(
              "[aria-label*='pagination' i], [data-testid*='pagination' i]"
            )
          )
        );
      case "metric":
        return Boolean(
          (isOverviewRoute() || isClustersRoute()) &&
          element.closest("main") &&
          !element.closest(
            "button, a, [role='button'], [role='tree'], [role='gridcell']"
          )
        );
      default:
        return false;
    }
  }

  function resolveTranslation(element, sourceText) {
    if (Object.prototype.hasOwnProperty.call(dictionary, sourceText)) {
      const translatedText = dictionary[sourceText];

      if (
        translatedText &&
        translatedText !== sourceText &&
        isApprovedUiText(element, sourceText)
      ) {
        return translatedText;
      }
    }

    for (const template of templates) {
      if (
        !(template?.pattern instanceof RegExp) ||
        !template.replacement ||
        !isTemplateContext(element, template.context)
      ) {
        continue;
      }

      const translatedText = sourceText.replace(
        template.pattern,
        template.replacement
      );

      if (translatedText !== sourceText) {
        return translatedText;
      }
    }

    return "";
  }

  function shouldIgnoreTextNode(node) {
    const parent = node.parentElement;

    return (
      !parent ||
      parent.isContentEditable ||
      Boolean(parent.closest(hardIgnoredTextSelector)) ||
      isUserContentElement(parent)
    );
  }

  function shouldIgnoreAttribute(element, attributeName) {
    if (!element.isConnected) {
      return true;
    }

    if (attributeName === "placeholder") {
      return (
        !element.matches("input[placeholder], textarea[placeholder]") ||
        isUserContentElement(element)
      );
    }

    return (
      !element.hasAttribute(attributeName) ||
      Boolean(element.closest(hardIgnoredAttributeSelector)) ||
      Boolean(element.closest("[role='textbox']")) ||
      isUserContentElement(element)
    );
  }

  function withOriginalSpacing(original, translated) {
    const leadingWhitespace = original.match(/^\s*/u)?.[0] ?? "";
    const trailingWhitespace = original.match(/\s*$/u)?.[0] ?? "";

    return `${leadingWhitespace}${translated}${trailingWhitespace}`;
  }

  function isRecordStillValid(element, record) {
    const translatedText = resolveTranslation(element, record.source);

    return (
      translatedText &&
      withOriginalSpacing(record.original, translatedText) === record.translated
    );
  }

  function translateTextNode(node) {
    if (!enabled || !node.isConnected) {
      return;
    }

    const currentValue = node.nodeValue ?? "";
    const previousRecord = translationRecords.get(node);
    const parent = node.parentElement;

    if (previousRecord) {
      if (shouldIgnoreTextNode(node)) {
        restoreTextNode(node);
        return;
      }

      if (
        currentValue === previousRecord.translated &&
        parent &&
        isRecordStillValid(parent, previousRecord)
      ) {
        connectedTranslatedNodes.add(node);
        return;
      }

      if (currentValue === previousRecord.translated) {
        restoreTextNode(node);
        return;
      }

      translationRecords.delete(node);
      connectedTranslatedNodes.delete(node);
    }

    const sourceText = normalizeText(currentValue);

    if (!sourceText || !parent || shouldIgnoreTextNode(node)) {
      return;
    }

    const translatedText = resolveTranslation(parent, sourceText);

    if (!translatedText) {
      return;
    }

    const nextValue = withOriginalSpacing(currentValue, translatedText);

    translationRecords.set(node, {
      original: currentValue,
      translated: nextValue,
      source: sourceText
    });
    connectedTranslatedNodes.add(node);
    node.nodeValue = nextValue;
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
    connectedTranslatedAttributeElements.add(element);
  }

  function deleteAttributeRecord(element, attributeName) {
    const records = attributeRecords.get(element);

    if (!records) {
      return;
    }

    records.delete(attributeName);

    if (records.size === 0) {
      attributeRecords.delete(element);
      connectedTranslatedAttributeElements.delete(element);
    }
  }

  function translateAttribute(element, attributeName) {
    if (!enabled || !element.isConnected) {
      return;
    }

    const previousRecord = getAttributeRecord(element, attributeName);

    if (!element.hasAttribute(attributeName)) {
      if (previousRecord) {
        deleteAttributeRecord(element, attributeName);
      }

      return;
    }

    const currentValue = element.getAttribute(attributeName) ?? "";

    if (shouldIgnoreAttribute(element, attributeName)) {
      if (previousRecord) {
        restoreAttribute(element, attributeName);
      }

      return;
    }

    if (previousRecord) {
      if (
        currentValue === previousRecord.translated &&
        isRecordStillValid(element, previousRecord)
      ) {
        connectedTranslatedAttributeElements.add(element);
        return;
      }

      if (currentValue === previousRecord.translated) {
        restoreAttribute(element, attributeName);
        return;
      }

      deleteAttributeRecord(element, attributeName);
    }

    const sourceText = normalizeText(currentValue);

    if (!sourceText) {
      return;
    }

    const translatedText = resolveTranslation(element, sourceText);

    if (!translatedText) {
      return;
    }

    const nextValue = withOriginalSpacing(currentValue, translatedText);

    setAttributeRecord(element, attributeName, {
      original: currentValue,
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

  function translateAttributes(root) {
    if (root.nodeType === Node.ELEMENT_NODE) {
      translateElementAttributes(root);

      if (
        root.matches(hardIgnoredAttributeSelector) ||
        isUserContentElement(root)
      ) {
        return;
      }
    }

    if (typeof root.querySelectorAll !== "function") {
      return;
    }

    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT,
      {
        acceptNode(element) {
          if (
            element.matches(hardIgnoredAttributeSelector) ||
            isUserContentElement(element)
          ) {
            return NodeFilter.FILTER_REJECT;
          }

          return element.matches(translatableAttributeSelector)
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_SKIP;
        }
      }
    );

    while (walker.nextNode()) {
      translateElementAttributes(walker.currentNode);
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

    if (
      root.nodeType !== Node.ELEMENT_NODE &&
      root.nodeType !== Node.DOCUMENT_NODE &&
      root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE
    ) {
      return;
    }

    restoreTrackedTranslationsInProtectedAreas(root);
    translateAttributes(root);

    if (
      root.nodeType === Node.ELEMENT_NODE &&
      (root.closest(hardIgnoredTextSelector) || isUserContentElement(root))
    ) {
      if (containsTrackedTranslations(root)) {
        restoreTextRoot(root);
      }

      return;
    }

    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            return (
              node.matches(hardIgnoredTextSelector) ||
              isUserContentElement(node)
            )
              ? NodeFilter.FILTER_REJECT
              : NodeFilter.FILTER_SKIP;
          }

          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    while (walker.nextNode()) {
      if (walker.currentNode.nodeType === Node.TEXT_NODE) {
        translateTextNode(walker.currentNode);
      }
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

  function restoreTextRoot(root) {
    if (!root?.isConnected) {
      return;
    }

    if (root.nodeType === Node.TEXT_NODE) {
      restoreTextNode(root);
      return;
    }

    if (typeof root.querySelectorAll !== "function") {
      return;
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

    while (walker.nextNode()) {
      restoreTextNode(walker.currentNode);
    }
  }

  function restoreAttributeElement(element) {
    const records = attributeRecords.get(element);

    if (!records) {
      return;
    }

    for (const attributeName of Array.from(records.keys())) {
      restoreAttribute(element, attributeName);
    }
  }

  function restoreAttributeRoot(root) {
    if (root?.nodeType === Node.ELEMENT_NODE) {
      restoreAttributeElement(root);
    }

    if (typeof root?.querySelectorAll !== "function") {
      return;
    }

    for (const element of root.querySelectorAll(translatableAttributeSelector)) {
      restoreAttributeElement(element);
    }
  }

  function restoreRoot(root) {
    restoreTextRoot(root);
    restoreAttributeRoot(root);
  }

  function isInsideUserContent(root) {
    if (root?.nodeType === Node.TEXT_NODE) {
      return isUserContentElement(root.parentElement);
    }

    return (
      root?.nodeType === Node.ELEMENT_NODE &&
      isUserContentElement(root)
    );
  }

  function containsTrackedTranslations(root) {
    if (!root) {
      return false;
    }

    if (root.nodeType === Node.TEXT_NODE) {
      return translationRecords.has(root);
    }

    if (
      root.nodeType === Node.ELEMENT_NODE &&
      attributeRecords.has(root)
    ) {
      return true;
    }

    if (typeof root.contains !== "function") {
      return false;
    }

    for (const node of connectedTranslatedNodes) {
      if (root.contains(node)) {
        return true;
      }
    }

    for (const element of connectedTranslatedAttributeElements) {
      if (root.contains(element)) {
        return true;
      }
    }

    return false;
  }

  function restoreTrackedTranslationsInProtectedAreas(root) {
    if (!containsTrackedTranslations(root)) {
      return;
    }

    const containsNode = (node) => root === node || root.contains?.(node);

    for (const node of Array.from(connectedTranslatedNodes)) {
      if (containsNode(node) && shouldIgnoreTextNode(node)) {
        restoreTextNode(node);
      }
    }

    for (const element of Array.from(connectedTranslatedAttributeElements)) {
      if (!containsNode(element)) {
        continue;
      }

      const records = attributeRecords.get(element);

      for (const attributeName of Array.from(records?.keys() ?? [])) {
        if (shouldIgnoreAttribute(element, attributeName)) {
          restoreAttribute(element, attributeName);
        }
      }
    }
  }

  function pruneDetachedNodes() {
    for (const node of connectedTranslatedNodes) {
      if (!node.isConnected) {
        restoreTextNode(node);
      }
    }

    for (const element of connectedTranslatedAttributeElements) {
      if (!element.isConnected) {
        restoreAttributeElement(element);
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
        timeout: 180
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

  function queueRoots(roots) {
    if (!enabled) {
      return;
    }

    const allRoots = new Set(pendingRoots);

    for (const root of roots) {
      if (!root) {
        continue;
      }

      if (isInsideUserContent(root)) {
        if (containsTrackedTranslations(root)) {
          restoreRoot(root);
        }

        continue;
      }

      allRoots.add(root);
    }

    pendingRoots.clear();

    for (const root of allRoots) {
      let ancestor = root.parentNode;
      let isCovered = false;

      while (ancestor) {
        if (allRoots.has(ancestor)) {
          isCovered = true;
          break;
        }

        ancestor = ancestor.parentNode;
      }

      if (!isCovered) {
        pendingRoots.add(root);
      }
    }

    if (pendingRoots.size > 0) {
      scheduleFlush();
    }
  }

  function queueRoot(root) {
    queueRoots([root]);
  }

  function queueMutationRoots(roots) {
    queueRoots(Array.from(roots).filter((root) => root?.isConnected));
  }

  function restoreOriginalText() {
    for (const node of Array.from(connectedTranslatedNodes)) {
      restoreTextNode(node);
    }

    connectedTranslatedNodes.clear();

    for (const element of Array.from(connectedTranslatedAttributeElements)) {
      restoreAttributeElement(element);
    }

    connectedTranslatedAttributeElements.clear();
  }

  function setEnabled(nextEnabled) {
    const shouldEnable = nextEnabled !== false;

    if (enabled === shouldEnable) {
      if (shouldEnable) {
        queueRoot(document.body ?? document.documentElement);
      }

      return;
    }

    enabled = shouldEnable;
    pendingRoots.clear();
    cancelScheduledFlush();

    if (enabled) {
      queueRoot(document.body ?? document.documentElement);
    } else {
      restoreOriginalText();
    }
  }

  function handleRouteChange() {
    if (!preferenceLoaded) {
      return;
    }

    pendingRoots.clear();
    cancelScheduledFlush();
    restoreTrackedTranslationsInProtectedAreas(
      document.body ?? document.documentElement
    );

    if (enabled) {
      queueRoot(document.body ?? document.documentElement);
    }
  }

  const observer = new MutationObserver((mutations) => {
    if (!preferenceLoaded) {
      return;
    }

    let shouldPrune = false;
    const addedNodesByTarget = new Map();
    const dirtyRoots = new Set();

    for (const mutation of mutations) {
      if (mutation.type === "attributes") {
        const attributeName = mutation.attributeName;

        if (translatableAttributes.includes(attributeName)) {
          const record = getAttributeRecord(mutation.target, attributeName);

          if (
            record &&
            mutation.target.getAttribute(attributeName) === record.translated
          ) {
            continue;
          }

          if (enabled) {
            dirtyRoots.add(mutation.target);
          } else {
            restoreAttribute(mutation.target, attributeName);
          }

          continue;
        }

        if (!enabled) {
          if (containsTrackedTranslations(mutation.target)) {
            restoreRoot(mutation.target);
          }

          continue;
        }

        if (isInsideUserContent(mutation.target)) {
          if (containsTrackedTranslations(mutation.target)) {
            restoreRoot(mutation.target);
          }
        } else {
          dirtyRoots.add(mutation.target);
        }

        continue;
      }

      if (mutation.type === "characterData") {
        const record = translationRecords.get(mutation.target);

        if (record && mutation.target.nodeValue === record.translated) {
          continue;
        }

        if (enabled) {
          dirtyRoots.add(mutation.target);
        } else {
          restoreTextNode(mutation.target);
        }

        continue;
      }

      if (enabled && mutation.removedNodes.length > 0) {
        shouldPrune = true;
      }

      if (mutation.addedNodes.length === 0) {
        continue;
      }

      if (isInsideUserContent(mutation.target)) {
        if (containsTrackedTranslations(mutation.target)) {
          restoreRoot(mutation.target);
        }

        continue;
      }

      const safeAddedNodes = [];

      for (const node of mutation.addedNodes) {
        if (isInsideUserContent(node)) {
          if (containsTrackedTranslations(node)) {
            restoreRoot(node);
          }
        } else {
          safeAddedNodes.push(node);
        }
      }

      if (!enabled) {
        for (const node of safeAddedNodes) {
          if (containsTrackedTranslations(node)) {
            restoreRoot(node);
          }
        }

        continue;
      }

      if (safeAddedNodes.length > 0) {
        const aggregate = addedNodesByTarget.get(mutation.target) ?? {
          count: 0,
          firstNode: safeAddedNodes[0]
        };

        aggregate.count += safeAddedNodes.length;
        addedNodesByTarget.set(mutation.target, aggregate);
      }
    }

    for (const [target, aggregate] of addedNodesByTarget) {
      dirtyRoots.add(aggregate.count === 1 ? aggregate.firstNode : target);
    }

    queueMutationRoots(dirtyRoots);

    if (enabled && shouldPrune) {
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
      "data-mongodb-translate",
      "data-testid",
      "role",
      "type",
      "href",
      "aria-live",
      "aria-label",
      "title",
      "placeholder"
    ]
  });

  window.addEventListener("hashchange", handleRouteChange);
  window.addEventListener("popstate", handleRouteChange);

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
