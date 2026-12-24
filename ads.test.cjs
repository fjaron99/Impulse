const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const code = fs.readFileSync(path.join(__dirname, "ads.js"), "utf8");
function environment(config) {
  const events = {}, scripts = [];
  const container = {hidden:true, replaceChildren(...children){this.children=children;}};
  const window = {siteAdsConfig:config, addEventListener(name, fn){events[name]=fn;}};
  const document = {
    readyState:"complete", querySelector:()=>container,
    createElement(tag){return {tag, dataset:{}, style:{}};},
    head:{appendChild(script){scripts.push(script);}}
  };
  vm.runInNewContext(code,{window,document});
  return {window,container,events,scripts};
}
test("ads stay off without valid IDs and consent",()=>{
  const e=environment({enabled:true,publisherId:"ca-pub-1234567890123456",slot:"1234567890"});
  assert.equal(e.scripts.length,0);
  e.window.siteAdsConsentReady=true;e.events["site-ads-consent-ready"]();
  assert.equal(e.scripts.length,1);assert.equal(e.container.hidden,false);
  e.events["site-ads-consent-ready"]();assert.equal(e.scripts.length,1);
  const bad=environment({enabled:true,publisherId:"invalid",slot:"1234567890"});
  bad.window.siteAdsConsentReady=true;bad.events["site-ads-consent-ready"]();
  assert.equal(bad.scripts.length,0);
});
