"use strict";
importScripts("core/sites.js");

const optionalSites = TRANSLATION_SITES.filter(({ origins }) => origins.length);
const scriptId = ({ id }) => `translate-${id}`;
let pending = Promise.resolve();

async function syncScripts() {
  const registered = new Map((await chrome.scripting.getRegisteredContentScripts())
    .map((script) => [script.id, script]));
  for (const site of optionalSites) {
    const id = scriptId(site);
    const previous = registered.get(id);
    if (!await chrome.permissions.contains({ origins: site.origins })) {
      if (previous) await chrome.scripting.unregisterContentScripts({ ids: [id] });
      continue;
    }

    const files = ["core/preferences.js", `sites/${site.id}/dictionary.js`, `sites/${site.id}/content.js`];
    const config = { id, matches: site.origins, js: files, runAt: "document_idle",
      allFrames: false, persistAcrossSessions: true };
    if (!previous) await chrome.scripting.registerContentScripts([config]);
    else if (JSON.stringify(previous.js) !== JSON.stringify(files) ||
      JSON.stringify(previous.matches) !== JSON.stringify(site.origins) ||
      previous.runAt !== config.runAt || previous.allFrames === true || previous.persistAcrossSessions === false) {
      await chrome.scripting.updateContentScripts([config]);
    }
  }
}
function scheduleSync() {
  pending = pending.catch(() => {}).then(syncScripts);
  return pending;
}
function syncOnEvent() {
  scheduleSync().catch((error) => console.warn("翻译站点注册失败", error));
}
chrome.runtime.onInstalled.addListener(syncOnEvent);
chrome.runtime.onStartup.addListener(syncOnEvent);
chrome.permissions.onAdded.addListener(syncOnEvent);
chrome.permissions.onRemoved.addListener(() => {
  // Unregistration applies to future documents; the preference change also
  // restores pages where the old content script is already running.
  for (const site of optionalSites) {
    chrome.permissions.contains({ origins: site.origins }).then((allowed) => {
      if (!allowed) return chrome.storage.local.set({ [site.key]: false });
    }).catch((error) => console.warn("无法同步已撤销的站点权限", error));
  }
  syncOnEvent();
});
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== "sync-translation-sites" || sender.url !== chrome.runtime.getURL("popup.html")) return;
  scheduleSync().then(() => reply({ ok: true }), () => reply({ ok: false }));
  return true;
});
