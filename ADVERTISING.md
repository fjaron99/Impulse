# Website advertising

Advertising is off by default. The site makes no advertising requests while it is off. Project promotions are first-party links and do not pay commissions.

## Provider options

- [Google AdSense](https://support.google.com/adsense/answer/12131223) requires site review. Check [site URL eligibility](https://support.google.com/adsense/answer/2784438) before applying, especially for hosted subdomains. Create a responsive ad unit after approval.
- [EthicalAds](https://www.ethicalads.io/publishers/) focuses on developer audiences and reviews publishers. Its [publisher guide](https://www.ethicalads.io/publisher-guide/) explains placement. Check the [publisher policy](https://www.ethicalads.io/publisher-policy/) for restrictions on competing ads and eligibility. Approval and revenue are not guaranteed.
- [Carbon Ads](https://www.carbonads.net/join) and [Adsterra](https://adsterra.com/blog/set-up-publishers-dashboard/) are additional options to evaluate. Carbon targets established technical audiences. Adsterra says it has [no minimum traffic requirement](https://adsterra.com/blog/set-up-publishers-dashboard/) and offers banners. Site approval and a generated code are still required. Neither is integrated here.

## Activation

Obtain approval in your own provider account. In ads-config.js set enabled to true, provider to "adsense" or "ethicalads", and enter the public publisher ID. AdSense also requires the 10-digit slot ID. For EthicalAds use the publisher slug supplied by EthicalAds. Never commit passwords or account credentials. Use one provider per page.

Integrate an appropriate consent management platform before activation. Set window.siteAdsConsentReady to true and dispatch site-ads-consent-ready only after applicable visitor choices permit requests. Do not set the flag unconditionally. Google requires a certified consent platform for relevant EEA, UK and Swiss traffic. See [Google consent guidance](https://support.google.com/adsense/answer/13554116). Update the privacy notice for the actual data processing.

Keep placements clearly labeled and away from game controls. Never click your own ads or encourage clicks. Provider approval, traffic and placement rules determine whether ads serve.

## Hosting limits

[GitHub Pages terms](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features#pages) prohibit using Pages to run an online business, e-commerce site, or site primarily facilitating commercial transactions. [GitHub's advertising policy](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies#10-advertising-on-github) also says advertising should not be the primary focus. Keep these sites as project showcases. Review a suitable commercial host before turning them into a business or ad-focused service. Provider acceptance of github.io subdomains is unverified.
