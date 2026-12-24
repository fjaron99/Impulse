(() => {
  "use strict";
  let started = false;
  function start() {
    const config = window.siteAdsConfig;
    if (started || !config?.enabled || window.siteAdsConsentReady !== true) return;
    const provider = config.provider || "adsense";
    const valid = provider === "adsense"
      ? /^ca-pub-\d{16}$/.test(config.publisherId) && /^\d{10}$/.test(config.slot)
      : provider === "ethicalads" && /^[a-z0-9][a-z0-9_-]{1,80}$/.test(config.publisherId);
    if (!valid) return;
    const container = document.querySelector("[data-ad-placement]");
    if (!container) return;
    started = true;
    const label = document.createElement("p");
    label.textContent = "Advertisement";
    const unit = document.createElement(provider === "adsense" ? "ins" : "div");
    unit.className = provider === "adsense" ? "adsbygoogle ad-unit" : "ad-unit";
    if (provider === "adsense") {
      unit.dataset.adClient = config.publisherId;
      unit.dataset.adSlot = config.slot;
      unit.dataset.adFormat = "auto";
      unit.dataset.fullWidthResponsive = "true";
    } else {
      unit.dataset.eaPublisher = config.publisherId;
      unit.dataset.eaType = "image";
    }
    container.replaceChildren(label, unit);
    container.hidden = false;
    const script = document.createElement("script");
    script.async = true;
    if (provider === "adsense") {
      script.crossOrigin = "anonymous";
      script.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(config.publisherId);
      script.onload = () => {
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); }
        catch { container.hidden = true; }
      };
    } else {
      script.src = "https://media.ethicalads.io/media/client/ethicalads.min.js";
    }
    script.onerror = () => { container.hidden = true; };
    document.head.appendChild(script);
  }
  window.addEventListener("site-ads-consent-ready", start);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
