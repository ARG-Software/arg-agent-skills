# Submitting, gating CI, the legal layer, and handling a rejection

Everything in this file that reaches a store (an upload, a submission, a reply, a rollout, a setting) is outward-facing. Show the user the exact command or the exact text first and run it only when they say so.

## 1. From release tag to store build

The ARG base owns versions: release-please tags `v<version>` from Conventional Commits, and the store version is that version. Build numbers (`CFBundleVersion`, `versionCode`) are monotonic and come from EAS or CI, never from a hand edit. The store submission is a step after the release, not part of the PR that changed the code.

| Step | iOS | Android |
| --- | --- | --- |
| Verify | the project's verify command, then `scan-project.mjs . --exit-code` and `check-listing.mjs ... --exit-code` | same, adding `--merged-manifest` to the scan once the bundle exists |
| Build | `xcodebuild -scheme <Scheme> -configuration Release archive -archivePath build/App.xcarchive` then `xcodebuild -exportArchive -archivePath build/App.xcarchive -exportOptionsPlist ExportOptions.plist -exportPath build/`; Expo: `eas build --platform ios --profile production` | `./gradlew bundleRelease`; Expo: `eas build --platform android --profile production` |
| Inspect the artifact | `unzip -q build/App.ipa -d ipa && plutil -p ipa/Payload/*.app/Info.plist`; `codesign -dvv ipa/Payload/*.app`; the privacy manifests of the app and of every embedded framework; the icon set and the launch storyboard; the IPA size | `bundletool dump manifest --bundle app/build/outputs/bundle/release/app-release.aab`; `bundletool get-size total`; `unzip -l` for the ABIs under `lib/`; `zipalign -c -P 16 -v 4` on the universal APK |
| Upload (ask first) | `xcrun altool --upload-app -f build/App.ipa -t ios --apiKey <key id> --apiIssuer <issuer>`, Transporter, `fastlane pilot upload`, or `eas submit --platform ios` | Play Console upload, `fastlane supply --aab ...`, Gradle Play Publisher, or `eas submit --platform android` |
| Test track first | TestFlight internal, then external testers | Internal testing, then closed testing (the 12-tester rule for a new personal account), then open testing |
| Metadata | `fastlane deliver` or `asc metadata push` after `check-listing.mjs` passes; creative assets, age rating, privacy labels and declarations by hand in App Store Connect | `fastlane supply` or the Console; Data safety, content rating and declarations by hand |
| Submit for review (ask first) | App Store Connect, or `fastlane deliver --submit_for_review` | Promote the release to production in the Console |
| Rollout | Phased release over 7 days, which you can pause | Staged rollout from a small percentage, watch vitals, raise the percentage |
| Watch | Crashes in Xcode Organizer, ratings, Resolution Center | Android vitals (user-perceived crash rate and ANR rate against Play's bad-behaviour thresholds), pre-launch report, Policy status |

Keep the signing material out of git. API keys for App Store Connect and the Play service account live in CI secrets or EAS secrets, documented in `.env.example` with dummy values. Never print them in logs or reports.

### Over-the-air updates

JavaScript-only updates (Expo Updates, CodePush) ship without review only when they stay within the reviewed app's purpose and features (Apple 2.5.2) and match the installed runtime version. A new feature, a new permission, a new SDK or a native change goes through the stores. Mention the update mechanism and its scope in the review notes.

## 2. Gating CI on store compliance

Add a job to the project's CI next to `verify`. It runs on every PR that touches the app and before a release:

```yaml
  store-preflight:
    name: store-preflight
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - name: Store rules over source, configuration and manifests
        run: node .claude/skills/arg-app-store-submission/scripts/scan-project.mjs . --exit-code
      - name: Listing text
        run: node .claude/skills/arg-app-store-submission/scripts/check-listing.mjs fastlane/metadata --exit-code
```

- `--exit-code` fails on blocking and likely findings and exits 2 when no iOS or Android project is recognised, so an empty run never passes.
- When the release build exists in the job, add `--merged-manifest app/build/intermediates/merged_manifests/release/AndroidManifest.xml` so the permissions and components that libraries add are read. The IPA's embedded privacy manifests and the 16 KB alignment of native libraries stay a manual artifact check (section 1).
- A false positive is fixed in the code or by narrowing the rule in a PR that says why, never by skipping the job. `--json` hands the findings to a review bot or a dashboard.
- The flows a static scan cannot prove get an end-to-end test (Maestro or Detox for React Native, XCUITest, Espresso): sign up, delete the account, sign in again and expect failure; buy and restore; the AI consent screen before the first request. Run them on at least one platform per PR and on both before a release.
- Before the Release PR merges or a build goes to production, offer mutation testing on the code changed since the last release, as the base asks.
- Record the readiness checks in `store-readiness.json`; a CI step can fail when a check is `fail`, or when `demo-account-live` or `privacy-declarations-agree` is not `pass`.

## 3. The legal layer the stores do not review

Passing review does not make an app legal where it ships. These rules are dated and litigated; verify each against the primary source and bring in counsel for the ones that bite. Last checked 2026-12-02.

| Jurisdiction | Rule | Date | What the app or team needs |
| --- | --- | --- | --- |
| EU | Digital Services Act trader status | Apple enforces since 2025-02-17 | Trader information verified in App Store Connect (and in Play Console where asked); apps without it are removed from the EU storefront |
| EU | AI Act Article 50 transparency | since 2026-08-02; machine-readable marking grace until 2026-12-02 for systems already on the market | Tell EU users they interact with an AI system at or before the first interaction; mark generated audio, image, video and text; deepfakes labelled |
| EU | European Accessibility Act (Directive 2019/882) | since 2025-06-28 | Apps offering covered services meet EN 301 549 / WCAG 2.1 AA and publish accessibility information; microenterprises are exempt |
| EU | Digital Markets Act alternative payments and external offers | ongoing | The StoreKit External Purchase and External Purchase Link entitlements, the disclosure sheet, IAP at least as prominent when offered, reporting, and the minors rules |
| US | External purchase links on the US storefront | since May 2025 | Allowed without the entitlement under 3.1.1(a); do not assume the same elsewhere |
| US states | App Store Accountability Acts (Texas enforced from 2026-06-04; Utah and Louisiana scheduled) | 2026 | Request the age category through Apple's Declared Age Range API or Play's Age Signals API, obtain parental consent for minors, re-request on a significant change (PermissionKit), handle revoked consent |
| US | COPPA (amended rule) | compliance date 2026-04-22 | Verifiable parental consent, separate opt-in for third-party disclosure, written retention and security programs for child-directed services |
| US | State privacy laws (California and others) | ongoing | Notice at collection, rights to know, delete and correct, "Do Not Sell or Share", Global Privacy Control |
| Brazil, Australia, Singapore | Age assurance for 18+ apps and, in Australia, under-16 restrictions for social media platforms | 2025 to 2026 | Use the store age APIs, state restrictions in the description, set regional ratings honestly |
| China mainland | MIIT filings, deep synthesis licence for AI, PIPL | ongoing | Local entity and filings, or exclude the storefront; no AI provider names in metadata |
| Everywhere | Sanctions | ongoing | Exclude embargoed territories from availability |

## 4. After a rejection

Apple writes in the Resolution Center with the guideline number and, usually, a screenshot. Google writes in the Policy status page and by email with the policy name. Either way:

1. **Read the exact rule cited** and the reviewer's observation. Do not guess at a different problem.
2. **Map it** to the row in [apple-app-store-rules.md](apple-app-store-rules.md) or [google-play-rules.md](google-play-rules.md), and to the app type checklist in [by-app-type.md](by-app-type.md). Classify the message: **Information Needed** (answer in the Resolution Center, often without a new build), **metadata rejected** (fix the listing, no new binary), **binary rejected** (fix, rebuild, resubmit), **policy violation** on Play (fix and resubmit, or appeal).
3. **Reproduce** what the reviewer saw, on a device, with the demo account. If you cannot reproduce it, ask the reviewer for the steps in a short reply; that is allowed and better than guessing.
4. **Fix the root cause** on a `fix/<slug>` branch with a failing test first, following the base. One PR per cause.
5. **Reply with specifics** (show the user the text first): what was wrong, what changed, where the reviewer can see it, and a fresh screen recording when a flow changed. Attach the licence or document when one was asked for.
6. **Resubmit** only a changed build or changed metadata. On Apple, use Developer Reject on the current submission when replacing the binary. On Google, an unchanged resubmission counts against the account.
7. **Appeal** only when you believe the reviewer applied the rule wrongly, with evidence: the guideline text, where the app satisfies it, a recording. Apple: the App Review Board through the Resolution Center. Google: the appeal form linked from the Policy status page. One appeal with complete evidence beats three partial ones.
8. **Log it** in `docs/store-rejections.md`: date, store, rule, cause, fix, outcome. The next preflight reads this file first.

What never helps: arguing tone, resubmitting unchanged "to get a different reviewer", creating another developer account, hiding the feature during review (2.5.19), or removing a feature the rule did not ask you to remove without telling the user.

### Replying in the Resolution Center

```markdown
Hello,

Thank you for the review. Regarding Guideline 5.1.1(v):

What was wrong: the "Delete account" control signed the user out without deleting the account.
What changed in build 413: the control now calls our account deletion endpoint, removes the account and its content, and shows the completion time. Signing in again with the deleted credentials fails.
Where to see it: Settings > Account > Delete account. A recording is at <URL> (0:40 to 1:30).

Demo account: unchanged, see the review notes.

Kind regards,
<name>
```

### Google Play appeal, in short

State the policy named in the notice, what the notice says the app does, what the app does (manifest line, Data safety entry, screenshot), and what changed if anything did. Keep it under a page.
