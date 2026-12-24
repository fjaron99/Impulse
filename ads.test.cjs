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
function consent(e) {
  e.window.siteAdsConsentReady=true;
  e.events["site-ads-consent-ready"]();
}
test("no request before consent or when disabled",()=>{
  const e=environment({enabled:true,publisherId:"ca-pub-1234567890123456",slot:"1234567890"});
  assert.equal(e.scripts.length,0);
  consent(e);
  assert.equal(e.scripts.length,1);
  assert.match(e.scripts[0].src,/googlesyndication/);
  assert.equal(e.container.hidden,false);
  consent(e);
  assert.equal(e.scripts.length,1);
  const off=environment({enabled:false,provider:"ethicalads",publisherId:"example"});
  consent(off);assert.equal(off.scripts.length,0);
});
test("EthicalAds uses its own placement and rejects invalid configuration",()=>{
  const e=environment({enabled:true,provider:"ethicalads",publisherId:"example-site"});
  consent(e);
  assert.equal(e.scripts[0].src,"https://media.ethicalads.io/media/client/ethicalads.min.js");
  assert.equal(e.container.children[1].dataset.eaPublisher,"example-site");
  for(const config of [
    {enabled:true,provider:"unknown",publisherId:"example"},
    {enabled:true,provider:"ethicalads",publisherId:"bad<script>"},
    {enabled:true,provider:"adsense",publisherId:"ca-pub-1234567890123456",slot:"invalid"}
  ]) {
    const bad=environment(config);consent(bad);assert.equal(bad.scripts.length,0);
  }
});
