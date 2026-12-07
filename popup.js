(() => {
  "use strict";
  const sites = document.querySelector("#sites");
  const status = document.querySelector("#status");
  document.querySelector("#version").textContent = `V${chrome.runtime.getManifest().version}`;
  const controls = [];

  async function readSite(site) {
    const [settings, allowed] = await Promise.all([
      chrome.storage.local.get({ [site.key]: site.id === "github" }),
      site.origins.length ? chrome.permissions.contains({ origins: site.origins }) : true
    ]);
    return { allowed, enabled: allowed && settings[site.key] === true };
  }

  for (const site of TRANSLATION_SITES) {
    const label = document.createElement("label");
    label.className = "control-row";
    const name = document.createElement("span");
    name.className = "control-row__label";
    name.textContent = site.name;
    const control = document.createElement("span");
    control.className = "switch";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("role", "switch");
    input.disabled = true;
    const track = document.createElement("span");
    track.className = "switch__track";
    track.setAttribute("aria-hidden", "true");
    const thumb = document.createElement("span");
    thumb.className = "switch__thumb";
    track.append(thumb);
    control.append(input, track);
    label.append(name, control);
    sites.append(label);

    let busy = false;
    let state = { enabled: false, allowed: false };
    async function refresh() {
      state = await readSite(site);
      input.checked = state.enabled;
      input.disabled = busy;
    }
    controls.push(() => { if (!busy) return refresh(); });

    input.addEventListener("change", async () => {
      const desired = input.checked;
      const before = state.enabled;
      busy = true;
      input.disabled = true;
      status.textContent = "";
      try {
        if (desired && site.origins.length && !state.allowed &&
            !await chrome.permissions.request({ origins: site.origins })) {
          status.textContent = "未授权，翻译保持关闭。";
          return;
        }

        if (desired && site.origins.length) {
          const result = await chrome.runtime.sendMessage({ type: "sync-translation-sites" });
          if (!result?.ok) throw new Error("注册失败");
        }
        await chrome.storage.local.set({ [site.key]: desired });
        status.textContent = desired && site.origins.length
          ? "已启用。刷新已打开的对应网页即可翻译。"
          : "设置已保存。";
      } catch {
        input.checked = before;
        status.textContent = "无法保存站点设置，请重试。";
      } finally {
        busy = false;
        await refresh().catch(() => { input.disabled = true; });
      }
    });
  }
  function refreshAll() {
    Promise.all(controls.map((refresh) => refresh()))
      .catch(() => { status.textContent = "读取站点状态失败，请重新打开此面板。"; });
  }
  refreshAll();
  chrome.permissions.onAdded.addListener(refreshAll);
  chrome.permissions.onRemoved.addListener(refreshAll);
  chrome.storage.onChanged.addListener((_, area) => { if (area === "local") refreshAll(); });
})();
