const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {execFileSync}=require("node:child_process");
const crypto = require("node:crypto");
const root=process.env.TEST_EXTENSION_PATH;
const profile=fs.mkdtempSync("/tmp/release-profile-");
const executablePath=process.env.TEST_CHROME_EXECUTABLE;
const id=[...crypto.createHash("sha256").update(root).digest("hex").slice(0,32)].map(x=>String.fromCharCode(97+parseInt(x,16))).join("");
const url=`chrome-extension://${id}/popup.html`;
const launch=()=>chromium.launchPersistentContext(profile,{executablePath,headless:false,
  ignoreDefaultArgs:["--disable-extensions"],
  args:[`--disable-extensions-except=${root}`,`--load-extension=${root}`,"--window-position=0,0","--window-size=1220,840","--lang=en-US"]});
(async()=>{
 let ctx=await launch();
 try {
   let p=ctx.pages()[0]||await ctx.newPage();
   await p.goto(url); await p.locator(".control-row").click({timeout:6000});
   await p.waitForFunction(async()=> (await chrome.storage.local.get("githubZhEnabled")).githubZhEnabled===false);
   console.log("1.0.4 stored paused preference");
 } finally {await ctx.close()}
 fs.rmSync(root,{recursive:true});fs.cpSync(process.env.TEST_UPGRADE_PATH,root,{recursive:true});
 ctx=await launch();
 try{
   const p=ctx.pages()[0]||await ctx.newPage();
   await p.goto(url);
   const checks=p.getByRole("switch");
   await checks.nth(4).waitFor(); assert.equal(await checks.count(),5);
   assert.deepEqual(await checks.evaluateAll(xs=>xs.map(x=>x.checked)),[false,false,false,false,false]);
   console.log("1.1.0 same-ID upgrade retains pause and defaults four new sites to off");
   const pages=[
     ["https://github.com/cli/cli/releases","Releases","发行版",'data-component="PH_Title"'],
     ["https://vercel.com/dashboard","Dashboard","控制台",""],
     ["https://cloud.mongodb.com/","Project Overview","项目概览",""],
     ["https://console.neon.tech/","Ask AI","询问 AI",""],
     ["https://yandex.cloud/","Все категории сервисов","全部服务类别",""]
   ];
   for (const [page,orig,tr,attr] of pages){
     const host=new URL(page).origin;
     await ctx.route(host+"/**",r=>r.fulfill({contentType:"text/html; charset=utf-8",body:`<!doctype html><body><nav>${attr ? '<h1 id="label" '+attr+'>'+orig+'</h1>' : '<a href="/settings" id="label">'+orig+'</a>'}</nav><pre><code>${orig}</code></pre><input value="${orig}"></body>`}));
   }
   const git=await ctx.newPage();
   await git.goto(pages[0][0]); await git.waitForTimeout(1000);
   assert.equal(await git.locator("#label").textContent(),"Releases");
   await p.locator(".control-row").nth(0).click();
   await git.waitForFunction(()=>document.querySelector("#label").textContent==="发行版",{},{timeout:5000});
   console.log("GitHub translated in Chrome and setting works");
   await git.close();
   await p.bringToFront();
   for(let i=1;i<pages.length;i++){
     const [page,orig,tr]=pages[i];
     await p.locator('.control-row').nth(i).click({timeout:3000});
     await p.waitForTimeout(600);
     if(process.env.TEST_ALLOW_POINT){ const [x,y]=process.env.TEST_ALLOW_POINT.split(',');execFileSync('xdotool',['mousemove',x,y,'click','1']); }
     try { await p.waitForFunction(i=>{let x=document.querySelectorAll('[role=switch]')[i];return x.checked&&!x.disabled;},i,{timeout:4500}); }
     catch(e){console.log("Chrome native grant not completed",i,await p.locator("#status").textContent());execFileSync('import',['-window','root',process.env.TEST_SCREENSHOT]); throw e;}
     const tab=await ctx.newPage();
     tab.on("pageerror", (e)=>console.log("Page script error",e.message));
     const response=await tab.goto(page);
     console.log("Navigation",response?.status(),tab.url());
     if(i===4){
       const w=ctx.serviceWorkers().find(w=>w.url().endsWith("/background.js"));
       if(w) console.log("Yandex Chrome state",JSON.stringify(await w.evaluate(async()=>({permissions:await chrome.permissions.getAll(),scripts:await chrome.scripting.getRegisteredContentScripts(),settings:await chrome.storage.local.get(null)}))));
     }
     try {await tab.waitForFunction(tr=>document.querySelector("#label")?.textContent===tr,tr,{timeout:5000});} catch(e){console.log("Expected translated text; saw",JSON.stringify(await tab.locator("body").innerText()));throw e;}
     assert.equal(await tab.locator("code").textContent(),orig);
     assert.equal(await tab.locator("input").inputValue(),orig);
     if(i===4){
       await ctx.route("https://console.yandex.cloud/**",r=>r.fulfill({contentType:"text/html; charset=utf-8",body:`<!doctype html><nav><a id="label">${orig}</a></nav>`}));
       const sub=await ctx.newPage();
       await sub.goto("https://console.yandex.cloud/");
       await sub.waitForFunction(tr=>document.querySelector("#label")?.textContent===tr,tr,{timeout:5000});
       await sub.close();
       console.log("Yandex subdomain translated under the same grant");
     }
     await p.bringToFront(); await p.locator(".control-row").nth(i).click();
     await tab.waitForFunction(orig=>document.querySelector("#label").textContent===orig,orig,{timeout:5000});
     await tab.close(); await p.bringToFront();
     console.log("Chrome optional grant + translation + restore",page);
   }
 } finally {await ctx.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
