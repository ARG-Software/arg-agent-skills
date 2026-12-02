# Store listing, declarations and review notes

The listing is reviewed as strictly as the binary. Most metadata rejections come from five causes: a field over its limit, a mention of another platform, a screenshot that does not show the app in use, a subscription description without a Terms of Use link, and review notes that leave the reviewer guessing. `scripts/check-listing.mjs` catches the text problems; the rest is read by hand.

## Where the listing lives

| Layout | Files | Notes |
| --- | --- | --- |
| fastlane `deliver` (Apple) | `fastlane/metadata/<locale>/name.txt`, `subtitle.txt`, `description.txt`, `keywords.txt`, `promotional_text.txt`, `release_notes.txt`, `privacy_url.txt`, `support_url.txt`, `marketing_url.txt`; `fastlane/metadata/review_information/notes.txt`, `demo_user.txt`, `demo_password.txt`, `first_name.txt`, `last_name.txt`, `email_address.txt`, `phone_number.txt`; `fastlane/screenshots/<locale>/` | `fastlane deliver download_metadata` pulls the current listing |
| fastlane `supply` (Play) | `fastlane/metadata/android/<locale>/title.txt`, `short_description.txt`, `full_description.txt`, `video.txt`, `changelogs/<versionCode>.txt`, `images/` | `fastlane supply init` pulls the current listing |
| `asc` CLI (Apple) | `asc metadata pull --app <id> --version <version> --dir ./metadata` writes `app-info/*.json` and `version/<version>/<locale>.json` | `asc auth login` first; `asc metadata push --dry-run` previews a push |
| EAS Metadata (Expo, Apple) | `eas metadata:pull` writes `store.config.json` with `apple.info.<locale>` (title, subtitle, description, keywords, releaseNotes, promoText, privacyPolicyUrl, supportUrl, marketingUrl) and `apple.review` | `eas metadata:push` after review |
| App Store Connect and Play Console | the web UI | Creative assets, age rating, privacy labels, Data safety, declarations and pricing live only here |

Run the checker on any of the first four:

```bash
node <skill-dir>/scripts/check-listing.mjs fastlane/metadata --exit-code
node <skill-dir>/scripts/check-listing.mjs fastlane/metadata/android --store play
node <skill-dir>/scripts/check-listing.mjs ./metadata                # asc layout
node <skill-dir>/scripts/check-listing.mjs ./store.config.json       # EAS Metadata
node <skill-dir>/scripts/check-listing.mjs fastlane/metadata --check-urls --json
```

## Apple fields

| Field | Limit | Rules |
| --- | --- | --- |
| Name | 30 | Unique, no other developer's brand, no prices, no "iPhone" or other Apple product names, no "for kids" outside the Kids Category |
| Subtitle | 30 | Describes the app, no prices or claims |
| Promotional text | 170 | Can change without a new version |
| Description | 4000 | Accurate; names what needs a purchase; for subscriptions, a working Terms of Use (EULA) link and a Privacy Policy link; no other platforms; no pricing that can go stale |
| Keywords | 100 | Comma separated, no spaces after commas needed, no competitor or brand names you do not own, no duplicates of the name, no AI provider names for the China storefront |
| What's New | 4000 | Significant changes listed with specificity |
| Privacy Policy URL | required | Reachable, names third parties including AI providers, matches the privacy labels |
| Support URL | required | Reachable with a contact method |
| Marketing URL | optional | Reachable |
| Copyright | required | Year and owner |
| Age rating | required | Every question answered, including the newer capability and medical questions; the rating may differ by country |
| App Privacy (nutrition labels) | required | Every data type collected or linked, by you and your SDKs, with purpose and whether it is used for tracking |
| Category | required | The most fitting one; a Health and Fitness or Medical category triggers the medical device declaration |
| Pricing and availability | required | Storefronts chosen deliberately: China mainland requires compliance answers; the EU requires trader status; regulated apps restrict to licensed regions |
| Screenshots | per the current App Store Connect specification | The app in use on this build, for every device family supported, iPad included when the app runs on iPad; static frames are allowed, device frames in previews are not |
| App previews | up to 3 per device, 15 to 30 seconds | Screen capture only, narration and text overlays allowed |
| Creative assets (product page header, search result assets) | per the Asset Library | Relate to the app or brand, suitable for 4+, no specific or discounted prices, no references to other apps, no unverifiable claims (2.3.14) |
| EULA | optional | A custom EULA here, or Apple's standard EULA linked from the description when the app sells subscriptions |
| Contact information for review | required | A phone number in international format with the country code, an email that is read during the review |

## Google Play fields

| Field | Limit | Rules |
| --- | --- | --- |
| App name | 30 | No excessive capitalisation beyond the brand, no emoji, no repeated punctuation, no ranking or price words |
| Short description | 80 | Same |
| Full description | 4000 | Accurate, no keyword stuffing, no unattributed testimonials, no misleading performance claims |
| Release notes | 500 per locale | What changed |
| App icon | 512 x 512 PNG | Matches the installed icon |
| Feature graphic | 1024 x 500 | Required for promotion placements |
| Screenshots | 2 to 8 per form factor, 16:9 or 9:16 | The app in use; tablets, Chromebooks, Wear and TV when supported; from April 2027 Play also expects foldable screenshots and adaptive layouts, check the current Console notice |
| Privacy policy URL | required | Reachable, matches the Data safety form |
| Contact email | required | Monitored |
| Category and tags | required | Fitting |
| Content rating (IARC) | required | Honest; simulated gambling, loot boxes and user interaction declared |
| Target audience and content | required | Children or not; the Families policy follows |
| Data safety | required | Collected, shared, encrypted in transit, deletion request available, optional or required, per data type, SDKs included |
| App access | required | "All functionality is available without special access", or instructions and credentials for the reviewer |
| Ads declaration | required | Whether the app shows ads |
| Other declarations when they apply | required | News, government, financial features, health apps, VPN, foreground service types, photo and video permissions, all files access, COVID-19 |
| Countries | required | Exclude where the app is not licensed or not legal |
| Testing tracks | required for a new personal account | Internal, closed (12 testers, 14 days), open, production |

## Screenshots and previews that pass

- Capture from this build, on the real device sizes, signed in to a realistic demo account with fictional data.
- The first two screenshots show the core feature in use. Splash, login, empty states and marketing slogans alone fail 2.3.3.
- Text overlays are allowed; prices in overlays must match the store price today.
- No images of other platforms' devices, no Apple devices next to competitors, no Apple logos exploited.
- Previews: screen recording only, no hands, no device frames, no footage from outside the app.

## Review notes

Apple's App Review commonly asks new submissions for six things, and sends an "Information Needed" message when any is missing. Write all six into the review notes before submitting. Google Play asks for the credentials and instructions in the App access declaration.

1. **Screen recording on a physical device**, starting at launch and walking the typical flow, including registration, sign-in and account deletion, purchases and subscriptions, user-generated content with report and block, and every permission prompt. Host it on a URL that stays alive during the review. Keep it under five minutes.
2. **Purpose**: the problem the app solves and for whom, in two or three sentences.
3. **Access instructions and credentials**: a demo account with a real password that does not expire for at least two weeks, without two-factor authentication the reviewer cannot pass, and the tap path to every feature behind login, payment, region or a feature flag. Name every remote flag that gates a user-facing feature, its default state during review, and how to turn it on (2.5.19).
4. **External services**: the authentication provider, payment processors, AI providers (and where the consent screen appears), analytics, storage, data providers.
5. **Regional differences**: which features differ by region and why (licensing, China, age assurance), or one sentence confirming the app behaves the same everywhere.
6. **Regulated industry documentation** when it applies: licences, regulatory clearances, the SPA licence for Brazil betting, the VPN licence for territories that require one, the medical clearance link.

Template, in your own words per section. Replace every bracket; delete a section that does not apply and say so in one line.

```markdown
## Screen recording
[URL]. Recorded on [device, OS version]. Shows launch, onboarding, [core feature], sign-in and account deletion, a purchase and Restore Purchases, the camera and location prompts.

## Purpose
[App] helps [audience] [do what] by [how]. [What a website cannot do.]

## Access
Demo account: [email] / [password], valid until [date at least two weeks out], no two-factor prompt.
Path to [gated feature]: Settings > [tab] > [control].
Feature flags: [flag name] gates [feature]; it is ON for the review build. No feature turns on after approval.

## External services
Authentication: [provider]. Payments: StoreKit for digital goods; [processor] for physical goods only. AI: [provider], receives prompts and attached photos after the consent screen at [location]. Analytics: [provider], after ATT. Storage: [provider].

## Regional differences
[None. The app behaves the same in every region.] or [AI chat is disabled in China mainland: no deep synthesis licence. Betting is available only in regions listed in the attached licence.]

## Regulated industry
[Licence or clearance, issuer, number, link]. Not applicable: [reason].
```

A short "What to test" line per new feature in What's New plus the notes satisfies 2.3.1(a). "Bug fixes and performance improvements" alone is accepted for a release with no new feature.

## Demo account rules

- Create it for the review, with data that exercises every feature (an order history, a subscription, content to report).
- No two-factor authentication, no SMS code, no email magic link the reviewer cannot receive. If two-factor is mandatory for everyone, provide a documented bypass for the demo account and say so.
- It must not expire during the review window plus two weeks, and it must survive a password-reset attempt by the reviewer.
- The backend it talks to is production, and it stays up for the whole review window. A staging backend that is down over a weekend is a rejection.
- Test the credentials yourself the day you submit, from a device that has never signed in.

## Privacy declarations that must agree

Four documents describe the same behaviour and are compared with each other and with the binary during review:

| Document | Where | Covers |
| --- | --- | --- |
| Privacy manifest `PrivacyInfo.xcprivacy` | the app and every SDK | Required Reason APIs, tracking, tracking domains, collected data types |
| App Privacy answers (nutrition labels) | App Store Connect | Data collected, linked, used for tracking, purpose |
| Data safety form | Play Console | Data collected and shared, encryption, deletion, optionality |
| Privacy policy | your URL | Everything above in prose, with third parties named |

Build one list from the SDK manifests, the network calls and the backend, then fill all four from that list. When they disagree, the stricter store finds it.
