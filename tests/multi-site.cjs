const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const { JSDOM } = require("jsdom");
const root = path.resolve(__dirname, "..");
const source = (name) => readFileSync(path.join(root, name), "utf8");
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(fn) {
  for (let index = 0; index < 55; ++index) {
    if (fn()) return;
    await settle(25);
  }
  assert.ok(fn(), "condition not reached");
}

const ctx = vm.createContext({});
vm.runInContext(source("core/sites.js"), ctx);
const sites = ctx.TRANSLATION_SITES;
const manifest = JSON.parse(source("manifest.json"));
const fixtures = [
  ["vercel", "https://vercel.com/", "Dashboard", "控制台"],
  ["mongodb", "https://cloud.mongodb.com/", "Project Overview", "项目概览"],
  ["neon", "https://console.neon.tech/", "Ask AI", "询问 AI"],
  ["yandex", "https://yandex.cloud/", "Все категории сервисов", "全部服务类别"]
];

for (const [id, url, english, chinese] of fixtures) {
  test(`${id}: off by default; translate and restore without touching input or code`, async () => {
    const site = sites.find((item) => item.id === id);
    const dom = new JSDOM(`<body><nav><a id="label" href="/settings">${english}</a></nav>
      <pre><code id="code">${english}</code></pre><input id="value" value="${english}"></body>`,
      { url, runScripts: "outside-only", pretendToBeVisual: true });
    try {
      const {window} = dom;
      const handlers = [];
      window.chrome = {storage: {
        local: {get: (defaults, reply) => reply(defaults)},
        onChanged: {addListener: (fn) => handlers.push(fn)}
      }};
      for (const file of ["core/preferences.js", `sites/${id}/dictionary.js`, `sites/${id}/content.js`]) window.eval(source(file));
      const label = window.document.querySelector("#label");
      await settle(900);
      assert.equal(label.textContent, english);
      const change = (key, newValue) => handlers.forEach((fn) => fn({ [key]: {newValue} }, "local"));
      change("githubZhEnabled", true);
      assert.equal(label.textContent, english);
      change(site.key, true);
      await until(() => label.textContent === chinese);
      assert.equal(window.document.querySelector("#code").textContent, english);
      assert.equal(window.document.querySelector("#value").value, english);
      const another = label.cloneNode();
      another.textContent = english;
      label.after(another);
      await until(() => another.textContent === chinese);
      change(site.key, false);
      await until(() => label.textContent === english && another.textContent === english);
    } finally {
      dom.window.close();
    }
  });
}

test("only GitHub has built-in site access, optional grants register exactly their site's scripts", async () => {
  assert.deepEqual(manifest.content_scripts.map(({matches}) => matches), [["https://github.com/*"]]);
  assert.deepEqual(manifest.optional_host_permissions, Array.from(sites).flatMap((s) => [...s.origins]));
  const grants = new Set();
  const registered = new Map();
  const prefs = {};
  const event = () => ({addListener(fn) { this.handler = fn; }});
  const chrome = {
    permissions: {
      contains: async ({origins}) => origins.every((origin) => grants.has(origin)),
      onAdded: event(), onRemoved: event()
    },
    scripting: {
      getRegisteredContentScripts: async () => [...registered.values()],
      registerContentScripts: async (scripts) => scripts.forEach((s) => {
        assert.ok(!registered.has(s.id));
        registered.set(s.id,s);
      }),
      updateContentScripts: async (scripts) => scripts.forEach((s) => registered.set(s.id,s)),
      unregisterContentScripts: async ({ids}) => ids.forEach((id) => registered.delete(id))
    },
    storage: {local: {set: async (update) => Object.assign(prefs,update)}},
    runtime: {onInstalled: event(), onStartup: event(), onMessage: event(), getURL: (p) => `chrome-extension://test/${p}`}
  };
  const scope = vm.createContext({ chrome, console });
  scope.importScripts = (p) => vm.runInContext(source(p),scope);
  vm.runInContext(source("background.js"), scope);
  const sync = () => new Promise((resolve) => chrome.runtime.onMessage.handler({type:"sync-translation-sites"}, {url:chrome.runtime.getURL("popup.html")}, resolve));
  assert.equal((await sync()).ok,true);
  assert.equal(registered.size,0);
  grants.add("https://*.yandex.cloud/*");
  chrome.permissions.onAdded.handler();
  assert.equal((await sync()).ok,true);
  assert.deepEqual([...registered.keys()],["translate-yandex"]);
  assert.deepEqual(Array.from(registered.get("translate-yandex").js),
    ["core/preferences.js","sites/yandex/dictionary.js","sites/yandex/content.js"]);
  grants.delete("https://*.yandex.cloud/*");
  chrome.permissions.onRemoved.handler();
  assert.equal((await sync()).ok,true);
  assert.equal(registered.size,0);
  assert.equal(prefs.yandexCloudZhEnabled,false);
});

test("popup preserves a paused GitHub install and never enables a denied site", async () => {
  const dom = new JSDOM(source("popup.html"), { runScripts:"outside-only" });
  try {
    const {window}=dom;
    const prefs={githubZhEnabled:false};
    const granted=new Set();
    const requested=[];
    let allow=false;
    let synchronizations=0;
    const event = () => ({addListener() {}});
    window.chrome = {
      storage:{local:{get:async (defaults)=>({...defaults,...prefs}),set:async (update)=>Object.assign(prefs,update)},onChanged:event()},
      permissions:{
        contains:async ({origins})=>origins.every((origin)=>granted.has(origin)),
        request:async ({origins})=>{
          requested.push(...origins);
          if (allow) origins.forEach((origin)=>granted.add(origin));
          return allow;
        },onAdded:event(),onRemoved:event()
      },
      runtime:{getManifest:()=>manifest,sendMessage:async()=>{++synchronizations;return {ok:true};}}
    };
    window.eval(source("core/sites.js"));
    window.eval(source("popup.js"));
    const switches=[...window.document.querySelectorAll("[role=switch]")];
    await until(()=>switches.length===5 && switches.every((node)=>!node.disabled));
    assert.deepEqual(switches.map((node)=>node.checked),[false,false,false,false,false]);
    switches[1].click();
    await until(()=>!switches[1].disabled);
    assert.deepEqual(requested,["https://vercel.com/*"]);
    assert.equal(synchronizations,0);
    assert.equal(switches[1].checked,false);
    assert.equal(prefs.vercelZhEnabled,undefined);
    allow=true;
    switches[1].click();
    await until(()=>!switches[1].disabled);
    assert.deepEqual(switches.map((node)=>node.checked),[false,true,false,false,false]);
    assert.equal(prefs.vercelZhEnabled,true);
    assert.equal(prefs.githubZhEnabled,false);
    assert.equal(synchronizations,1);
  } finally { dom.window.close(); }
});
