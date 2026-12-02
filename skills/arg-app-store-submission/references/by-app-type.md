# Checks by app type

Start with **Every app**, then add every type that fits. Each type lists the Apple rules, the Google Play rules, and the flows to walk on a device, because the static read cannot prove them. Rule details, the scanner rule ids and the manual checks are in [apple-app-store-rules.md](apple-app-store-rules.md) and [google-play-rules.md](google-play-rules.md).

## Every app

- **Apple**: 2.1 complete and final, demo account and live backend; 2.3 accurate metadata (2.3.3 screenshots, 2.3.7 name, 2.3.10 no other platforms); 2.3.1(a) review notes with specificity; 2.3.6 age rating; 2.5.1 public APIs; 2.5.5 IPv6; 2.5.19 nothing hidden; 5.1.1 privacy policy in Connect and in the app, consent, minimisation, purpose strings, account deletion when accounts exist; 5.1.2 ATT when tracking; privacy manifest; SDK floor; export compliance; 1.5 support URL; 5.6.1 system review prompt.
- **Play**: target API 36; Data safety form; privacy policy; content rating; `android:exported`; no `debuggable`; foreground service types; restricted permissions; 16 KB and 64-bit for native code; account deletion in-app and web; App access declaration with test credentials; the 12-tester closed test for a new personal account.
- **Walk on a device**: first launch signed out on a slow network and on the oldest supported OS; every permission prompt; every link in settings; sign-in and sign-out.

## Subscriptions and in-app purchases

- **Apple**: 3.1.1 IAP for all digital goods, Restore Purchases, loot box odds, currencies that do not expire; 3.1.2 ongoing value, 7-day minimum, the purchase screen with title, length, price, Privacy Policy and Terms of Use links, the billed amount as the most prominent price, trial duration and post-trial price; Terms of Use link in the App Store description for every locale, or a custom EULA in Connect; 2.3.2 which features need a purchase; 2.1(b) products attached and functional; 4.10 no charging for OS features; 3.2.2(x) no forced ratings. External links only as 3.1.1(a) allows for the storefront.
- **Play**: Play Billing Library 8+; Play Billing for digital goods; subscription terms before purchase; easy cancellation; odds for loot boxes; the external offers or user-choice billing declarations when used.
- **Walk on a device**: buy each product in sandbox, cancel and resubscribe, Restore Purchases on a second device or after reinstall, the trial screen as an ineligible user, upgrade and downgrade between tiers.

## Social, user-generated content, messaging and chat

- **Apple**: 1.2 filter, report with timely action, block, published contact, removal of nonconsensual intimate imagery including AI-generated; random and anonymous chat apps count; 1.2.1(a) age restriction of content above the rating; 4.8 login services; 5.1.1(v) account deletion and no forced social login when the core function is not social; 2.5.14 recording consent; 5.1.2 ATT; 4.5.4 push optional; 2.3.6 age rating including the social media questions; regional age-assurance laws (see [submission-ci-and-rejection.md](submission-ci-and-rejection.md), legal layer).
- **Play**: Child Safety Standards for social and dating (published standards, in-app reporting, point of contact, CSAM reporting where required); anonymous and random chat apps are age-restricted and may not target children; prominent disclosure for contacts and media access; Data safety sharing entries for every message or media backend.
- **Walk on a device**: post, report, block, see the block take effect, find the contact information, delete the account and confirm the content is gone or anonymised.

## Kids and families

- **Apple**: 1.3 no external links, purchases or distractions outside a parental gate, no third-party ads, analytics only without identifiers, location or personal data; 5.1.4 COPPA and GDPR-K, no personal or device information to third parties; 2.3.8 "for kids" wording reserved for the Kids Category; 2.5.18 no ads in extensions, widgets or watchOS; age rating honest.
- **Play**: Families policy, target audience declaration, self-certified ad SDKs only, no unapproved SDKs, Teacher Approved program if wanted; no anonymous chat for children.
- **Walk on a device**: every outbound link and purchase behind the gate; the gate cannot be passed by a child; no ad SDK initialises (check the network log).

## Health, fitness and medical

- **Apple**: 1.4.1 methodology disclosed, no sensor-only diagnostics, a reminder to consult a doctor, the regulatory clearance link in the review notes when it exists; 1.4.2 dosage calculators from approved entities; 5.1.3 no HealthKit data for ads or marketing, no false data written, no health data in iCloud, informed consent and ethics review for research; 5.1.1(ix) legal entity; 2.5.18 no ads targeted on health data; the regulated medical device status declared in Connect for the EEA, UK and US (since 2026-03-26).
- **Play**: Health apps declaration, a justification per Health Connect permission, organisation account, medical disclaimer or device labelling, no health data for ads.
- **Walk on a device**: HealthKit or Health Connect permission prompts, data written back to the store, the disclaimer at first use, the consent flow for research.

## Finance, crypto, trading and loans

- **Apple**: 3.1.5 wallets only from an Organization account, no on-device mining, exchanges only by the licensed exchange, ICOs and crypto-securities from approved institutions, no crypto rewards for tasks; 3.2.2(viii) no binary options, CFD and FOREX licensed everywhere offered; 3.2.2(ix) personal loans at or under 36% APR including fees and never due in full within 60 days, terms disclosed; 5.1.1(ix) legal entity; 1.1.6 no misleading investment claims; 3.1.1 NFTs through IAP and no feature unlocks through ownership; a licensing opinion and a demo account in the review notes; availability restricted to licensed regions.
- **Play**: Financial features declaration, licences per country, the personal loans policy, organisation account, no crypto mining, exchanges and wallets per the policy, no misleading promises.
- **Walk on a device**: KYC and onboarding with the demo account, a transaction in sandbox, the loan terms screen, region restriction with a VPN or a different storefront account.

## AI and generative features

- **Apple**: 5.1.2(i) explicit consent naming the third-party provider and the data sent, before the first request, even through your own backend proxy, with a way to withdraw; 5.1.1(i) providers named in the privacy policy and the App Privacy answers; 1.2 AI content creation counts as UGC (filter, report, block, contact, removal of nonconsensual intimate imagery); 1.1.4 no generated nudity; 2.5.19 no AI capability that appears only after approval; 2.3.1(a) AI features described in the notes; 4.1(c) and 2.3.7 no provider brand in the name or keywords without approval; 4.7 for chatbot platforms and plug-ins; 3.1.1 credits through IAP; China mainland storefront: remove AI provider names from every locale or exclude the storefront, and answer the AI-generated content compliance questions in Connect.
- **Play**: AI-generated content policy (reporting and flagging of offensive output in the app, filtering, no nonconsensual imagery, honest content rating); Data safety entries for prompts and uploads shared with the provider; prominent disclosure where personal data is sent.
- **Legal layer**: EU users must be told they interact with an AI system (EU AI Act Article 50, in force since 2026-08-02) and generated audio, image, video and text must carry a machine-readable marking (systems already on the market have until 2026-12-02).
- **Walk on a device**: the consent screen appears before the first request, declining leaves the rest of the app usable, the withdraw option stops requests, a harmful prompt is refused or flagged, the report control works.

## VPN and networking

- **Apple**: 5.4 `NEVPNManager`, Organization account, no data sold or shared, an on-screen declaration of collected data and its use before purchase or use, the licence in the review notes where a territory requires it, compliance with local law; 2.5.5 IPv6; 3.1.1 premium features through IAP; parental control and content blocking from approved providers may use the same API.
- **Play**: VPN declaration, `VpnService` as the core purpose, no traffic manipulation for analytics or ads, prominent disclosure.
- **Walk on a device**: the disclosure before connecting, the connection and disconnection, what the app logs.

## Games, gambling and real-money gaming

- **Apple**: 3.1.1 in-game currency, levels and content through IAP with odds for loot boxes; 1.1.2 enemies may not target a real race, culture, government or corporation; 5.3 licensed gambling only, lotteries from lottery entities, 5.3.3 no IAP for real-money credit, 5.3.4 licensed, geo-restricted and free on the App Store, Brazil fixed-odds betting with an SPA licence in the notes and a new version for verification; 2.3.6 and 2.3.8 honest rating with loot boxes declared (Brazil 18+); 4.7 for mini games, streaming games and emulators; 2.4.2 no mining or battery drain; 3.1.2(a) streaming game subscriptions without duplicate payment.
- **Play**: Real-money gambling and games policy (approved countries, licences, age gate, free download, geo-restriction, no Play Billing for real-money credit); the Families rules when children are an audience; loot box odds; the content rating with simulated gambling declared.
- **Walk on a device**: a purchase of currency and its spend, the odds disclosure before a loot box, the age gate, the geo block from a non-licensed region.

## macOS and the Mac App Store

- **Apple**: 2.4.5 sandboxed, entitlements matching functionality (Apple asks you to justify each one, especially `com.apple.security.temporary-exception.*`), packaged with Xcode, no third-party installer, no auto-launch or background processes after quit, no license screens or keys, updates only through the Mac App Store, current OS and no deprecated runtimes, localisations in one bundle; 2.5.2 self-contained; 2.3.10 metadata about the Mac experience; outside the Mac App Store, Developer ID signing, hardened runtime, notarisation and stapling instead.
- **Detect**: `plutil -p *.entitlements`; `codesign -d --entitlements :- <App.app>`; `grep -rnE "NWListener\|GCDWebServer\|Vapor" <source>` against `com.apple.security.network.server`; `grep -rnE "Downloads\|downloadsDirectory" <source>` against the Downloads entitlements.
- **Walk on a device**: launch, file open and save through the picker, quit and confirm no helper keeps running.

## Cross-platform frameworks

| Framework | Detect | Store-specific gaps to check |
| --- | --- | --- |
| React Native and Expo | `package.json` with `react-native` or `expo`; `app.json` or `app.config.ts` | Privacy manifest aggregation: each native module with Required Reason APIs ships its own manifest, and your own `PrivacyInfo.xcprivacy` covers `AsyncStorage` and your native code; OTA updates (Expo Updates, CodePush) stay within the reviewed purpose and are mentioned in the notes; `ios.infoPlist` purpose strings specific; `ios.config.usesNonExemptEncryption` set; `expo-tracking-transparency` when tracking SDKs exist; `expo-apple-authentication` when social login exists; Android `targetSdk` through `expo-build-properties`; Hermes bytecode and native libraries aligned for 16 KB; the Android `android:exported` values Expo generates for custom intent filters |
| Flutter | `pubspec.yaml` | `ios/Runner/PrivacyInfo.xcprivacy` and the plugins' manifests; `ios/Runner/Info.plist` purpose strings for every plugin that requests a permission; `android/app/build.gradle` `targetSdk`; plugins with native code aligned for 16 KB; the `sign_in_with_apple` package when social login exists; no `permission_handler` request without a disclosure |
| Capacitor, Ionic and Cordova | `capacitor.config.*`, `config.xml` | The 4.2 thin-wrapper risk when the app is one WebView to a remote URL: add native features and explain them in the notes; no `UIWebView` from an old plugin (`scan-project.mjs` rule `apple-uiwebview`); privacy manifest for the plugins; `android:exported` in the generated manifest; Play's WebView-only app scrutiny under minimum functionality |
| Kotlin Multiplatform, .NET MAUI, Unity | `shared/` with `kotlin("multiplatform")`, `*.csproj` with `net*-ios`, `ProjectSettings/` | Native libraries and the 16 KB and 64-bit requirements; Unity's ads and analytics packages against ATT and `AD_ID`; privacy manifest for the runtime; export compliance |

For a React Native or Expo app, the project rules of `arg-react-native` apply to every fix: device, network and storage access stays in infrastructure, the store ids and the privacy policy URL come from the config module, and build numbers come from EAS or CI.
