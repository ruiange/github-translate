"use strict";

// Shared by the site's isolated content scripts. Translation rules remain site-specific.
globalThis.observeTranslationPreference = function (key, defaultValue, { initial, change }) {
  let sawChange = false;
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !Object.hasOwn(changes, key)) return;
    sawChange = true;
    change(changes[key].newValue ?? defaultValue);
  });
  chrome.storage.local.get({ [key]: defaultValue }, (settings) => {
    // A change arriving during the initial read wins over its stale snapshot.
    initial(sawChange ? undefined : settings?.[key] ?? defaultValue);
  });
};
