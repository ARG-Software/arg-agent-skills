# Apple App Store rules: what to check and how

Organised by the five sections of the App Store Review Guidelines, plus the App Store Connect requirements that fail an upload before App Review ever sees it. Guideline numbers follow the October 16, 2026 revision. Apple revises the text several times a year, so when a number or a date matters for a verdict, open [developer.apple.com/app-store/review/guidelines](https://developer.apple.com/app-store/review/guidelines/) and [Apple Developer News](https://developer.apple.com/news/) and confirm it. Dated facts below were last checked on 2026-12-02.

Where a row names a `scan-project.mjs` rule, `node <skill-dir>/scripts/scan-project.mjs <project-dir>` detects it (`--list-rules` prints every id); the other rows are read by hand with the command given. A match is a lead, not a finding: read the surrounding code, drop matches in comments, tests and debug-only builds, and report a finding only when the problem is real. A check you could not run (no build, no App Store Connect access, no device) is **unknown**, never a pass.

## Requirements that fail the upload (App Store Connect)

| Requirement | Since | What to check | Fix |
| --- | --- | --- | --- |
| Built with Xcode 26 or later and a platform-26 SDK (iOS, iPadOS, tvOS, visionOS, watchOS) | 2026-04-28 | `xcodebuild -version`; in a built app, `DTXcode` and `DTSDKName` in `Info.plist`; for Expo, the EAS build image | Update Xcode or the EAS image. The minimum deployment target is unchanged, only the SDK used to build |
| Age rating questionnaire answered, including the 13+, 16+ and 18+ tiers and the newer capability questions | 2026-01-31 | App Store Connect, App Information, Age Rating | Answer every question honestly; updates are blocked until done |
| Privacy manifest (`PrivacyInfo.xcprivacy`) declaring Required Reason APIs, tracking and collected data; listed third-party SDKs must ship their own manifest and signature | 2024-05-01 | `scan-project.mjs` rules `apple-privacy-manifest-missing` and `apple-required-reason-api-undeclared`; upload errors ITMS-91053 and ITMS-91061 | Add the manifest to the app target and update SDKs to versions that ship one. See the table of Required Reason API categories below |
| Export compliance declared (`ITSAppUsesNonExemptEncryption`) | long-standing | `scan-project.mjs` rule `apple-export-compliance-missing` (reads `Info.plist` and `expo.ios.config.usesNonExemptEncryption`) | Set `false` when the app only uses exempt encryption such as HTTPS; otherwise `true` with the documentation. France may also need an ANSSI declaration uploaded in App Store Connect |
| DSA trader status verified for EU distribution | 2025-02-17 | App Store Connect, Business, Compliance | Submit the trader information; apps without it are removed from the EU storefront |
| Regulated medical device status declared for Health and Fitness or Medical apps in the EEA, UK and US, and for apps that declare frequent medical or treatment information | 2026-03-26 | App Store Connect, App Information, App Store Regulations and Permits | Declare Yes or No per country, with the regulatory information when Yes |
| Content rights question answered | long-standing | App Store Connect, App Information | Answer it and keep proof of rights for third-party content |
| China mainland compliance answers (ICP filing, AI-generated or synthetic content, security assessment) when the app is available there | rolling | App Store Connect, App Compliance | Answer for every app on that storefront, or deselect China mainland in availability |
| App icon, launch screen, and an IPA that installs | long-standing | `unzip -q App.ipa -d ipa && plutil -p ipa/Payload/*.app/Info.plist`, then check `Assets.car`, the launch storyboard and `PrivacyInfo.xcprivacy` in the bundle and in every embedded framework | Add the missing asset |

## 1. Safety

| Rule | What rejects | How to detect | Fix |
| --- | --- | --- | --- |
| 1.1 Objectionable content | Discriminatory, violent, pornographic or false content; an AI feature that generates nudity or sexual imagery (1.1.4) | Read the feature list and the prompts an AI feature accepts | Remove or filter; add an age restriction where the content is mature but allowed |
| 1.2 User-generated content | Any UGC, random or anonymous chat, or AI content creation app without a content filter, a report mechanism with timely action, blocking of abusive users, and published contact information; failing to remove nonconsensual intimate imagery after notice is a Code of Conduct violation | `grep -rniE "report(Content|User|Post)\|blockUser\|block_user\|flagContent\|moderat" <source>`; walk the flows on a device | Build all four controls, act on reports within 24 hours, and show them in the review recording |
| 1.3 Kids Category | External links, purchases or distractions outside a parental gate; third-party ads; third-party analytics that collect identifiers | `grep -rniE "firebase.*analytics\|admob\|appsflyer\|amplitude\|mixpanel" <source>`; check every outbound link | Parental gate, no third-party ads, analytics only without identifiers or location |
| 1.4 Physical harm | Medical claims without methodology, sensor-only diagnostics (blood pressure, glucose, oxygen) from the phone, drug dosage calculators from unapproved sources, encouragement of dangerous activities | Read the listing and the onboarding copy | Disclaimers, methodology, and the regulatory link in the review notes |
| 1.5 Developer information | No working support URL or contact method | `check-listing.mjs` (support URL present), `curl -sSI <support-url>` | Publish a support page with a contact method |
| 1.6 Data security | Secrets in the binary, plain HTTP for user data, disabled App Transport Security | `scan-project.mjs` rules `both-hardcoded-secret`, `both-plain-http-url` and `apple-ats-disabled` | Move secrets to the server or Keychain, use HTTPS, scope ATS exceptions to named hosts |

## 2. Performance

| Rule | What rejects | How to detect | Fix |
| --- | --- | --- | --- |
| 2.1(a) Completeness | Crashes, placeholder content, broken links, a staging backend, no demo account for features behind login, "coming soon" screens | `scan-project.mjs` rule `both-placeholder-copy`; `grep -rnE "staging\.\|dev\.\|localhost" <source>` for a non-production backend; run the release build on a device | Final content, production backend, a demo account that lasts two weeks |
| 2.1(b) IAP completeness | Products not visible, not functional, or not attached to the version | App Store Connect, In-App Purchases; test in sandbox | Attach the products to the version; the first product of each kind ships with a new version |
| 2.2 Beta | "Beta", "preview" or "trial version" in the app or listing | `check-listing.mjs` for the listing; `grep -rniE "\b(beta\|test version\|preview build)\b" <source>` for the app | TestFlight for betas; final release on the store |
| 2.3.1(a) Review notes | New features and product changes not described with specificity; "bug fixes and improvements" alone for a feature release | Read the review notes and What's New | Name each new feature, where it is, and how to reach it |
| 2.3.3, 2.3.4 Screenshots and previews | Screenshots that are only splash, login or marketing art; previews with device frames or footage from outside the app | Open the assets; `ffmpeg -i preview.mov -vframes 1 frame.jpg` to inspect | Capture the app in use; screen capture only for previews |
| 2.3.6 Age rating | Dishonest answers; unanswered newer questions | App Store Connect | Answer every question |
| 2.3.7 Name and keywords | Name over 30 characters, trademark stuffing, prices or irrelevant phrases in metadata | `check-listing.mjs` | Shorten and clean the fields |
| 2.3.8 Metadata audience | Metadata unsuitable for 4+, or "for kids" wording outside the Kids Category | Read icon, screenshots and copy | Keep metadata 4+ |
| 2.3.10 Other platforms | Names, icons or imagery of other mobile platforms or alternative marketplaces (Android, Google Play, APK, sideload, AltStore) in metadata or user-facing strings | `check-listing.mjs` for the listing; `scan-project.mjs` rule `apple-platform-mention` for user-facing strings in the app | Remove or make generic ("your previous device") |
| 2.3.12 What's New | Significant changes missing | Read the release notes | List them |
| 2.3.14 Creative assets | Product page header or search result assets with discounted or specific prices, references to other apps, unverifiable claims, or content unsuitable for all audiences | App Store Connect, Asset Library | Replace the asset |
| 2.4.1, 2.4.2 Hardware | iPhone app broken on iPad; battery drain, heat, background mining | Run on an iPad; profile in Instruments | Fix the layout; remove the drain |
| 2.4.5 Mac App Store | Not sandboxed, entitlements without matching functionality, auto-launch, custom installers or license screens | `plutil -p *.entitlements`; `codesign -d --entitlements :- <App.app>` | Remove unused entitlements; Apple asks you to justify each one |
| 2.5.1 Public APIs only | Private selectors, `dlopen`/`dlsym` tricks, deprecated frameworks; any `UIWebView` linkage is a hard rejection | `scan-project.mjs` rules `apple-private-api-or-dynamic-code` and `apple-uiwebview` | Replace with public APIs; `WKWebView` |
| 2.5.2 Self-contained | Downloading or executing code that changes the app's purpose or features; JavaScript or Expo updates are allowed only when they stay within the reviewed app's purpose | `scan-project.mjs` rule `apple-private-api-or-dynamic-code`; list the OTA update tooling by hand | Keep features in the submitted build; describe OTA scope in the notes |
| 2.5.4 Background modes | `UIBackgroundModes` the app does not use | `grep -rn -A6 UIBackgroundModes --include=Info.plist .` against the features | Remove the unused modes |
| 2.5.5 IPv6 | Hardcoded IPv4 addresses or IPv4-only networking | `scan-project.mjs` rule `both-ipv4-literal`; run the app on an IPv6-only network | Hostnames and `URLSession` or `Network.framework` |
| 2.5.14 Recording consent | Recording the screen, camera or microphone without explicit consent | Find `RPScreenRecorder`, `AVCaptureSession`, audio recording | Explicit consent before recording, with a visible indicator |
| 2.5.18 Advertising | Ads outside the main binary, ads targeting on sensitive data, interstitials without a visible close, no way to report an ad | Review the ad SDK configuration | Fix the ad behaviour |
| 2.5.19 Hidden features | Hidden, dormant or undocumented features; behaviour that changes after approval; obfuscation that hides functionality; feature flags that reveal features App Review never saw | `scan-project.mjs` rule `apple-review-environment-detection`; by hand, `grep -rnE "RemoteConfig\|LaunchDarkly\|Statsig\|GrowthBook\|ConfigCat\|featureFlag" <source>` for remote flags, `grep -rnE "Storefront\.current\|countryCode\|regionCode\|geoip" <source>` for region gates, and date gates | Remove review detection, ship what you review, and list every flag that gates a user-facing feature in the review notes with its default state and how to turn it on. Region gating for legal reasons is fine when the notes explain it |

## 3. Business

| Rule | What rejects | How to detect | Fix |
| --- | --- | --- | --- |
| 3.1.1 In-App Purchase | Digital content, subscriptions, credits, levels, NFTs or unlocks sold outside IAP (Stripe, PayPal, Braintree, license keys, crypto); loot boxes without odds; purchased currency that expires; restorable items without a Restore Purchases control | `scan-project.mjs` rules `both-external-payment` and `both-purchases-without-restore`; odds and expiry by reading the purchase code | StoreKit for digital goods; external payment only for physical goods and services; a Restore Purchases control that does something |
| 3.1.1(a) External purchase links | Buttons or links to outside purchase flows where the storefront does not allow them. The rules differ by storefront. The US storefront allows links without the StoreKit External Purchase Link Entitlement since May 2025. The EU allows alternative payments and links under the DMA with the entitlements, a disclosure sheet, IAP shown at least as prominently when offered, and reporting. Elsewhere, links to other purchase methods need the entitlement where Apple offers it, or are not allowed | Find external checkout URLs and read the storefront logic | Gate links per storefront; declare the entitlements; read the current 3.1.1(a) and 3.1.3 text before relying on this row |
| 3.1.2 Subscriptions | No ongoing value, period under 7 days, not working on all the user's devices; purchase screen without title, length, price (and per-unit price where appropriate), a working Privacy Policy link and a working Terms of Use (EULA) link; a calculated per-month price more prominent than the amount billed; free trial without duration and post-trial price; Terms of Use link missing from the App Store description; removing paid features when moving to subscriptions | `grep -rniE "paywall\|subscribe\|subscription" <source>` then read the screen; `check-listing.mjs` (Terms link in the description when the copy mentions subscriptions) | Make the billed amount the largest price element; add both links in the app and the description for every locale; set the Privacy Policy URL in App Store Connect |
| 3.1.3 Other purchase methods | Reader, multiplatform, enterprise, person-to-person and physical-goods exceptions misapplied; in-app steering outside the US storefront | Read the business model | Use the exception that fits, with its conditions |
| 3.1.5 Cryptocurrency | Wallets from an Individual account (must be an Organization); on-device mining; exchanges not operated by a licensed exchange; ICOs and crypto-securities outside approved institutions; crypto rewards for tasks | `grep -rniE "mining\s*pool\|stratum\+tcp\|hash\s*rate" <source>`; `grep -rniE "coinbase\|binance\|moonpay\|ramp\|wallet" <source>` | Organization enrolment, licensing evidence or a legal opinion in the review notes, regional availability restricted, and a demo account |
| 3.2.2 Unacceptable business | Personal loans over 36% APR or due in 60 days or less; binary options; forcing a rating or review to use features; App Store-like interfaces; ad fraud | Read loan terms; `grep -rniE "requestReview\|SKStoreReviewController" <source>` and the surrounding gate | Follow the limits; use the system review API without gating features |

## 4. Design

| Rule | What rejects | How to detect | Fix |
| --- | --- | --- | --- |
| 4.1 Copycats and others' brands | Cloning a popular app; another developer's brand, icon or product name in your icon or name without approval (for example "GPT" or "Claude" in the app name) | Read the name and icon | Own name and design |
| 4.2 Minimum functionality | A repackaged website, a thin WebView wrapper, marketing material, a link collection, a template app with no unique content | `grep -rnE "WKWebView\|react-native-webview\|InAppBrowser" <source>` plus a count of screens; fewer than three native screens and a single WebView to one URL is the classic case | Native features a website cannot offer: offline data, notifications tied to the app, device integrations, native navigation |
| 4.3 Spam | Several bundle ids for the same app; another undifferentiated dating, flashlight, wallpaper, sound effect, timer or fortune-telling app; drinking, Kama Sutra, fart or burp apps | Compare with the developer's other apps | One app with IAP variants; a meaningfully better experience, explained in the notes |
| 4.5.3, 4.5.4 Apple services | Spam through push, Live Activities or Game Center; push required to use the app; marketing push without opt-in | Read the notification code | Opt-in for marketing, app usable without push |
| 4.7 Mini apps, chatbots, plug-ins, emulators | Non-embedded software without privacy, moderation and payment compliance; native APIs exposed to it; no index with universal links; no age restriction | Read the plug-in or mini-app platform | Meet 4.7.1 to 4.7.5 |
| 4.8 Login services | Third-party or social login (Google, Facebook, X) without an equivalent privacy-focused option that limits data to name and email, lets users hide their email, and does not track. Sign in with Apple qualifies | `scan-project.mjs` rule `apple-social-login-without-apple` | Add Sign in with Apple at equal prominence |
| 4.0 Sign in with Apple experience | Asking for name or email again after Sign in with Apple; a custom button instead of the system one; rejecting relay addresses (`privaterelay.appleid.com`, and `private.icloud.com` for newer accounts) | `grep -rnE "privaterelay\.appleid\.com\|isValid.*[Ee]mail" <source>`; walk the flow with Hide My Email | Use the credential's name and email; accept both relay domains |
| 4.10 Monetising built-in capabilities | Charging for push, camera, iCloud or other OS features | Read the paywall | Remove the charge |

## 5. Legal

| Rule | What rejects | How to detect | Fix |
| --- | --- | --- | --- |
| 5.1.1(i) to (iv) Data collection | No privacy policy link in App Store Connect and in the app; data collected without consent; data not relevant to the core function required at sign-up (phone, gender, birth date, address); permission requests without a specific purpose string; a pre-permission screen whose button says "Allow" | `scan-project.mjs` rules `apple-purpose-string-empty` and `apple-purpose-string-vague`; `grep -rniE "isRequired\|validator\|required" <registration code>` for fields the sign-up requires | Specific purpose strings that name the feature ("Scan receipts to attach them to an expense"); make non-essential fields optional |
| 5.1.1(v) Account deletion | Account creation without in-app account deletion; deletion that only deactivates; a flow that dead-ends | `scan-project.mjs` rule `both-account-without-deletion`; delete a test account on a device and try to sign in again | A deletion flow that removes the account and its data, keeping only what the law requires, and that is reachable from settings |
| 5.1.1(ix) Regulated fields | Banking, finance, healthcare, gambling, legal cannabis, air travel and crypto exchanges from an Individual account | Developer account type | Enrol as the legal entity |
| 5.1.2(i) Data use and sharing | Sharing personal data with a third party, including a third-party AI provider, without clear disclosure and explicit permission first; a proxy through your own backend does not change who receives the data | `scan-project.mjs` rule `apple-ai-provider-without-consent`; then confirm on a device that the gate runs before the first request | A consent screen that names the provider and the data types, shown before the first request, with a way to withdraw; name the providers in the privacy policy and the App Privacy answers |
| 5.1.2(i) Tracking | Cross-app tracking or an ads or attribution SDK without App Tracking Transparency | `scan-project.mjs` rule `apple-tracking-without-att` | Request ATT before any tracking; set `NSPrivacyTracking` and the tracking domains in the manifest |
| 5.1.2 Not required | Requiring push, location or tracking to use the app or to get rewards | Read the gates | Make them optional |
| 5.1.3 Health | HealthKit data used for ads or marketing; health data written to iCloud; health research without informed consent and ethics review | `grep -rnE "HKHealthStore\|HealthKit" <source>` plus the sync and analytics code | Keep health data local or in the app's own secured backend; consent and ethics board for research |
| 5.1.4 Kids | Third-party analytics or ads collecting children's data; a non-Kids app implying children are the audience | Target audience and SDK list | COPPA and GDPR-K compliance; move to the Kids Category or change the copy |
| 5.1.5 Location | Always-on or background location without a clear, user-facing need | `grep -rn NSLocationAlwaysAndWhenInUseUsageDescription --include=Info.plist .` against the feature | When In Use unless the feature needs more |
| 5.2.5 Apple trademarks | Apple device images in the icon; "iPhone", "Siri" or "App Store" used as if endorsed | `check-listing.mjs` (name and subtitle); look at the icon | Remove the imagery and terms |
| 5.3 Gambling | Unlicensed gambling; lottery apps outside lottery entities; IAP for real-money gaming credit; not geo-restricted; Brazil fixed-odds betting without an SPA licence in the review notes | Read the business model and availability | Licences in the notes, geo-restriction, free on the App Store |
| 5.4 VPN | Not using `NEVPNManager`; an Individual account; data sold or shared; no on-screen disclosure before use; no licence where a territory requires one | `grep -rn NEVPNManager <source>`; account type | Fix each condition; disclosure before purchase or use |
| 5.6 Developer Code of Conduct | Custom review prompts instead of the system API; review manipulation; unverifiable developer identity | `grep -rniE "rate (us\|this app)\|leave a review" <source>` without `requestReview` | Use `SKStoreReviewController` or `requestReview` |

## Required Reason API categories

Each category used by the app or its SDKs must appear in `NSPrivacyAccessedAPITypes` with an approved reason code. SDKs on Apple's privacy-impacting list ship their own manifest; your manifest covers your own code.

| Category | Typical code | Manifest value |
| --- | --- | --- |
| File timestamp | `creationDate`, `modificationDate`, `stat()`, `getattrlist()` | `NSPrivacyAccessedAPICategoryFileTimestamp` |
| System boot time | `systemUptime`, `mach_absolute_time()`, `KERN_BOOTTIME` | `NSPrivacyAccessedAPICategorySystemBootTime` |
| Disk space | `volumeAvailableCapacity`, `statfs()` | `NSPrivacyAccessedAPICategoryDiskSpace` |
| Active keyboards | `UITextInputMode.activeInputModes` | `NSPrivacyAccessedAPICategoryActiveKeyboards` |
| User defaults | `UserDefaults`, React Native `AsyncStorage` | `NSPrivacyAccessedAPICategoryUserDefaults` |

`scan-project.mjs` compares the categories the app's own Swift and Objective-C code uses with what the manifest declares (rules `apple-privacy-manifest-missing` and `apple-required-reason-api-undeclared`). Native modules of a React Native or Flutter app ship their own manifests, which Xcode aggregates at build time.

A minimal manifest for an app that stores preferences and does not track:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>NSPrivacyTracking</key>
  <false/>
  <key>NSPrivacyTrackingDomains</key>
  <array/>
  <key>NSPrivacyCollectedDataTypes</key>
  <array/>
  <key>NSPrivacyAccessedAPITypes</key>
  <array>
    <dict>
      <key>NSPrivacyAccessedAPIType</key>
      <string>NSPrivacyAccessedAPICategoryUserDefaults</string>
      <key>NSPrivacyAccessedAPITypeReasons</key>
      <array>
        <string>CA92.1</string>
      </array>
    </dict>
  </array>
</dict>
</plist>
```

## Purpose strings

Every `*UsageDescription` key the app declares must say which feature uses the permission and why, in words a user understands. Reject these as too vague: "Camera access needed", "This app requires location", "For functionality". Accept: "Scan the barcode on a product to add it to your shopping list".

`scan-project.mjs` reports an empty value as `apple-purpose-string-empty` and a value under 20 characters or one that only names the permission as `apple-purpose-string-vague`, reading `Info.plist` and `expo.ios.infoPlist` in `app.json`. An `app.config.js` or `app.config.ts` cannot be read statically: export it to `app.json` or read its strings by hand.

## What a static read cannot prove

A string named `deleteAccount` does not prove the button deletes anything. A `restorePurchases` handler that swallows its error still passes a grep. Sign in with Apple behind a feature flag that is off in release shows in the source and not on the device. App Review taps the button. For every flow below, either walk it on a device (or simulator for most of them) and record the result, or report it as **unknown**:

- account creation, sign-in, and account deletion followed by a failed sign-in with the deleted credentials
- every purchase, the subscription screen's price hierarchy and links, and Restore Purchases
- Sign in with Apple, including Hide My Email
- every permission prompt and its purpose string
- report, block and content filtering in a UGC app
- the AI consent screen before the first request to a third-party provider
- the app on an IPv6-only network (macOS Internet Sharing can create one) and with no network at all

Turn the walks that matter most into end-to-end tests (Maestro, Detox, XCUITest) so they run before every release; a cloud device farm needs the user's approval before a build is uploaded to it.
