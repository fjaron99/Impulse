# Website advertising

Ads are off by default. The site makes no advertising requests while they are off.

To activate manual Google AdSense placements, first obtain approval for the site and create an ad unit in your own AdSense account. Set the public publisher ID and slot ID in `ads-config.js`, then enable the setting. These identifiers are public; never commit account credentials.

Integrate an appropriate consent management platform before enabling ads. Its integration must set `window.siteAdsConsentReady = true` and dispatch `site-ads-consent-ready` only after the visitor's applicable consent choices permit ad requests. Do not set this flag unconditionally. Google requires a certified consent platform for relevant EEA, UK and Swiss traffic. Follow the current provider requirements and publish a privacy notice that describes the actual data processing. This project does not supply or certify a consent platform.

Keep ads clearly labeled and away from game controls. Do not click your own ads or encourage clicks. Review the provider's placement rules and site eligibility before activation. Ads and earnings depend on provider approval and traffic.
