(() => {
  "use strict";
  let started = false;
  function start() {
    const config = window.siteAdsConfig;
    if (started || !config?.enabled || window.siteAdsConsentReady !== true ||
        !/^ca-pub-\d{16}$/.test(config.publisherId) || !/^\d{10}$/.test(config.slot)) return;
    const container = document.querySelector("[data-ad-placement]");
    if (!container) return;
    started = true;
    const label = document.createElement("p");
    label.textContent = "Advertisement";
    const unit = document.createElement("ins");
    unit.className = "adsbygoogle";
    unit.style.display = "block";
    unit.dataset.adClient = config.publisherId;
    unit.dataset.adSlot = config.slot;
    unit.dataset.adFormat = "auto";
    unit.dataset.fullWidthResponsive = "true";
    container.replaceChildren(label, unit);
    container.hidden = false;
    const script = document.createElement("script");
    script.async = true;
    script.crossOrigin = "anonymous";
    script.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(config.publisherId);
    script.onload = () => {
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); }
      catch { container.hidden = true; }
    };
    script.onerror = () => { container.hidden = true; };
    document.head.appendChild(script);
  }
  window.addEventListener("site-ads-consent-ready", start);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
