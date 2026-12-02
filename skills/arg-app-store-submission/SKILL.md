---
name: arg-app-store-submission
description: Get an iOS, macOS or Android app through Apple App Store and Google Play review, from preflight to submission and rejection. Use when asked whether an app is ready to submit, to run a preflight check, to review App Store Review Guidelines or Google Play policy compliance, to write or check the store listing, screenshots, review notes, demo account, privacy labels, Data safety form or privacy manifest, to check App Tracking Transparency, Sign in with Apple, account deletion, in-app purchase and subscription rules, target API level, Play Billing, 16 KB page size or permissions, to gate CI on store compliance, to upload or submit a build, or to answer a rejection, an Information Needed message or a Play Console policy notice. Checks source, configuration, built artifacts and listing, walks on a device the flows a scan cannot prove, reports what it could not observe as unknown, and cites the rule and a fix for every finding. Never uploads, submits, replies or changes store settings without the user.
license: MIT
metadata:
  author: ARG Software
  homepage: https://arg.software
---

# App Store and Google Play submission

A procedure for getting a mobile or Mac app through store review the first time, and for recovering quickly when it does not. It covers the build and the code, the listing and the declarations, the review notes and the demo account, the flows a reviewer taps, the submission itself, and the reply to a rejection, for the Apple App Store and Google Play in one pass. The procedure is ARG Software's own, distilled from the apps we have taken through both stores, and every rule in it is written against the stores' own published guidelines and policies.

Three rules come before everything else:

1. **A scan proves a flow exists, not that it works.** A string named `deleteAccount` is not a working deletion. Walk the flows a reviewer taps on a device, or report them as **unknown**. The two checks that stop most rejections on both stores can never stay unknown: a working demo account against a live production backend, and privacy declarations that match what the app and its SDKs really do.
2. **Nothing reaches a store without the user.** Uploading a build, submitting for review, promoting a track, replying in the Resolution Center or the Play Console, appealing, and changing availability, pricing, declarations or a rollout are outward-facing. Show the exact command or text first and act only on a yes.
3. **Dates are facts to verify.** Store requirements carry dates, and this skill's dates were checked on 2026-12-02. When a date or a guideline number decides a verdict, open the official page and confirm it before writing the finding.

<!-- arg-base:start -->
## ARG base: rules for every task

These rules are the same in every ARG skill. The **Stack profile** table in this skill fills in the stack-specific parts: the verify command, the `lib` folder, the architecture-test tool, the config module, and the release type. The full procedures, templates and checklists are in [references/arg-base.md](references/arg-base.md). Read it when you set up a project, open a PR, or release.

These rules work with any coding agent (Claude Code, Cursor, Codex, OpenCode, GitHub Copilot). Commands are plain `git`, `gh` and the stack's own CLI. Wherever a step says **ask the user**, stop and get confirmation first.

### Principles

1. **Dependencies point inward.** Domain knows nothing. Application knows the domain. Infrastructure and presentation sit at the edges. Only the composition root builds concrete classes and wires them together.
2. **Architecture is tested, not hoped for.** Every layer rule is an automated test or lint rule that runs in CI.
3. **Nothing reaches the default branch without a branch, a PR, a human review, and green CI.**
4. **Reusable, domain-neutral helpers live in the `lib` folder**, never copied between files.
5. **Unknown is not bad, and absent is not unknown.** If something could not be observed, report it as unknown. If it was observed and is missing, that is a real negative result.
6. **Versions come from commits.** Conventional Commits drive release-please: fix → patch, feat → minor, breaking → major.
7. **Secrets never live in git.** A tracked `.env.example` documents every variable. An untracked `.env` holds the real values.
8. **Follow the local style.** Read the neighbouring files before writing new ones, and match their naming, comment density, and idioms.
9. **A use case never calls another use case.** A use case or command/query handler never imports, injects or dispatches to another one, and never takes the mediator or command bus as a dependency. Shared logic moves down into the domain (an entity, value object, domain service or policy) or behind a port. A flow that spans several use cases is chained at the edge (a controller, a UI-facing service, a saga or process manager) or through a domain event and its handler.
10. **Business logic lives in the app, not in the database.** No stored procedures, triggers or database functions that hold business rules: they tie the logic to one database engine, so moving to another database (for example from relational to document) means porting the logic too. The database stores data and enforces integrity (keys, constraints, indexes). A stored procedure is a last resort, and **ask the user first**: explain the problem and whether fixing the schema, an index or the query would solve it instead. Only with their approval, add it behind a repository or port, keep it free of business rules, and note why in the code.

### On every task

1. **Check the branch, and never create one without asking.** Detect the default branch, and never assume it is `main`.
   - **On the default branch:** propose a branch name and ask the user before creating it.
   - **On a feature branch:** keep working there. Small changes, follow-ups and related fixes go on the current branch. If the work looks unrelated, ask whether to keep it on this branch or open a new one, and do what the user answers.

   Branch names:
   - `feature/<slug>` for a feature
   - `fix/<slug>` for a bug
   - `hotfix/<slug>` for an urgent fix
   - `refactor/<slug>` when behaviour does not change
   - `chore/<slug>` / `docs/<slug>` for everything else

   Never commit to the default branch. Never force-push a shared branch.
2. **Find the owning layer** for each part of the change. Put ports inward, adapters outward, and wire them in the composition root.
3. **Search the `lib` folder** before writing a small helper. Add a helper there only if it is generic and has more than one consumer.
4. **Put constants in policy or config.** Thresholds, limits, weights and timeouts go in policy/config files, never as magic numbers.
5. **Test at the owning boundary.** A bug fix starts with a failing test that reproduces it. Extend the architecture tests when you add a layer, alias, project, or owned package.
6. **New configuration** goes in `.env.example` (with a dummy value and a comment) and is read only through the stack's config module.
7. **Run the stack's verify command** before you push.
8. **Open a PR** whose title is a Conventional Commit: `feat(<scope>): ...`, `fix(<scope>): ...`, or `!` / `BREAKING CHANGE:` for breaking changes. Ask the user when you are unsure whether a change is breaking. Request a reviewer, who can be a teammate or the user reviewing their own diff.
9. **Never merge the PR yourself**, never bypass branch protection, and never merge a Release PR. Tell the user the PR is waiting for review and give them the link.
10. **Update `AGENTS.md` and `docs/`** in the same PR when a rule or behaviour changes.
11. **Offer mutation testing before production.** Before a Release PR is merged or a deploy goes to production, ask the user whether to run mutation testing on the code changed since the last release, with the stack's tool (Stryker, Stryker.NET, mutmut, cargo-mutants, Gremlins, PIT). Report the surviving mutants. See "Testing" in [references/arg-base.md](references/arg-base.md).
12. **Keep the context small.** In a long session, compact or clear the conversation context at natural break points: after a commit or push, when a task is done and the next one is unrelated, or once the conversation has grown long. First write down what the next step needs (the branch, what is done, what is left, open decisions), so nothing important is lost. Use the agent's own command for it, such as `/compact` or `/clear` in Claude Code. If the agent cannot do it itself, suggest it to the user.

### Naming: code reads like prose

Write every name in full, as a word a reader would use in a sentence. Never shorten a name to save characters.

- **Variables, parameters and fields** say what the value is: `response`, `request`, `configuration`, `dependencies`, `cancellationToken`, `element`, `pendingBookings`. Never `r`, `res`, `cfg`, `deps`, `ct`, `el`, `tmp`, `data2`.
- **Functions and methods** are verb phrases that say what they do: `startDnsServer`, `calculateTotalPrice`, `findOverlappingBookings`. Never `dnsSrv`, `calc`, `doIt`, `handle2`.
- **Lambda and callback parameters get real names too**, even in one-liners: `bookings.filter((booking) => booking.isActive)`, `RuleFor(command => command.UserId)`, `sort((first, second) => first.price - second.price)`. Never `(x) =>`, `(b) =>` or `(a, b) =>`.
- **Booleans read as questions**: `isExpired`, `hasPermission`, `canRetry`, `shouldNotify`.
- **Allowed short forms** are only acronyms that are better known than their long form (`id`, `url`, `html`, `http`, `json`, `sql`, `api`, `dns`, `uuid`) and the domain's own terms. Write them as words: `userId`, `parseUrl`, `HttpClient`.
- **Neighbouring code does not justify abbreviations.** Follow the local naming *pattern* (casing, suffixes, file names), but do not copy its abbreviations into new code.

### When a piece is missing

If the project lacks any of the following, propose adding it on a `chore/project-setup` branch, using the templates in [references/arg-base.md](references/arg-base.md):
- a CI workflow running verify plus a PR-title check
- a ruleset protecting the default branch
- squash-only merges
- a PR template and `CODEOWNERS`
- `AGENTS.md` as the single agent rulebook, with `CLAUDE.md` importing it
- release-please with a `RELEASE_PLEASE_TOKEN` secret
- `.env.example` plus the `.gitignore` rules for `.env`
- a `lib` folder
- architecture tests

Anything outward-facing needs the user's approval first: rulesets, repository settings, secrets, pushes, and PR comments.
<!-- arg-base:end -->

## Stack profile

This skill works on any mobile stack, so it fills the base terms from the app under review:

| Base term | In a store submission |
| --- | --- |
| **verify** | the app's own verify command for code fixes; for the preflight, `node <skill-dir>/scripts/scan-project.mjs <project-dir> --exit-code` over the source, the configuration and the merged manifest, plus `node <skill-dir>/scripts/check-listing.mjs <metadata-dir> --exit-code` for the listing; the rows of [references/apple-app-store-rules.md](references/apple-app-store-rules.md) and [references/google-play-rules.md](references/google-play-rules.md) that name no rule id are read by hand |
| **lib folder** | the app's `lib` folder (for a React Native app, `src/lib` as `arg-react-native` defines it); store-neutral helpers such as a purchase result mapper or a URL validator belong there |
| **arch-test tool** | the app's architecture tests; add a rule when a fix depends on a boundary, for example "only `infrastructure/purchases` imports StoreKit or Play Billing" and "only `infrastructure/analytics` initialises a tracking SDK, after consent" |
| **config module** | the app's config module; store ids, the privacy policy and support URLs, deep-link domains and the account deletion URL are configuration read there, never literals in screens |
| **release type** | the app's release-please type; the store version is the released version, build numbers come from EAS or CI, and the store submission is a step after the release tag, never part of the PR |

---

## 1. Modes

| Mode | When | What you do |
| --- | --- | --- |
| **Guidance** (default) | a question about a guideline or policy, one check, a rejection message to interpret | Answer from the rules references and section 8. No files, no scan unless it answers the question. |
| **Preflight** | "are we ready to submit", a release is coming, a CI gate is wanted | Run sections 2 to 6, write the report and the readiness record (section 6). |
| **Rejection** | the store rejected, removed or asked for information | Section 8, then the parts of the preflight the rejection touches. |

If the mode is unclear, ask one short question before creating any file.

## 2. Identify the app, the stores and what you can reach

1. **Platforms and framework.** An iOS or macOS app has an `.xcodeproj`, `.xcworkspace`, `Info.plist` or `Package.swift`. An Android app has `AndroidManifest.xml` and `build.gradle` or `build.gradle.kts`. React Native and Expo have `package.json` with `react-native` or `expo` and an `app.json` or `app.config.ts`; Flutter has `pubspec.yaml`; Capacitor and Ionic have `capacitor.config.*`. A repository with both native folders is checked against both stores in one pass. Framework-specific gaps are in [references/by-app-type.md](references/by-app-type.md).
2. **App type.** From the code, the dependencies and the listing: subscriptions or in-app purchases, social or user-generated content, kids, health or medical, finance or crypto, AI features, VPN, games or gambling, macOS. Each type adds rules in [references/by-app-type.md](references/by-app-type.md).
3. **Storefronts and regions.** Ask where the app ships. China mainland, the EU, several US states, Brazil and Australia each add requirements (sections 4 and 9).
4. **History.** Read `docs/store-rejections.md`, the previous `store-readiness.json`, `AGENTS.md`, and the installed ARG stack skill (for example `arg-react-native`), whose layer rules apply to every fix.
5. **Reach.** Ask what is available: App Store Connect and Play Console access (through `asc`, `fastlane` or the web), a built `.ipa`, `.apk` or `.aab`, a device or simulator, the backend. Everything you cannot reach becomes an **unknown** row in the report, never a pass.

## 3. Static checks: build, code and configuration

### 3.1 Gather the inputs

| Input | Where | What it answers |
| --- | --- | --- |
| Source | Swift, Objective-C, Kotlin, Java, TypeScript, Dart | login, purchases, deletion, tracking, AI calls, hidden features, hardcoded secrets and addresses |
| iOS configuration | `Info.plist` (or `expo.ios.infoPlist`), `*.entitlements`, `PrivacyInfo.xcprivacy`, `project.pbxproj` | purpose strings, background modes, entitlements, Required Reason APIs, export compliance, the SDK the build used |
| Android configuration | `AndroidManifest.xml` (source and merged), `build.gradle*`, `gradle/libs.versions.toml`, `gradle.properties` | permissions, components, foreground services, `targetSdk`, the Billing Library version, ads and auth SDKs |
| Dependency manifests | `Podfile.lock`, `Package.resolved`, `package.json`, `pubspec.lock`, the Gradle files | the SDK inventory behind the privacy declarations |
| Built artifacts | `.ipa` (unzip, `plutil -p`), `.apk` (`aapt2 dump badging`), `.aab` (`bundletool dump manifest`) | the merged manifest, embedded privacy manifests, icons, size, native library alignment |

A project that already runs a store compliance lint or scanner in CI is one more input: run it and treat its output as leads like any other match, never as the verdict.

### 3.2 Run the scanner, then read what it cannot see

```bash
node <skill-dir>/scripts/scan-project.mjs . --exit-code
node <skill-dir>/scripts/scan-project.mjs . --merged-manifest android/app/build/intermediates/merged_manifests/release/AndroidManifest.xml --json
node <skill-dir>/scripts/scan-project.mjs . --list-rules
```

It reads the inputs of 3.1, cites a rule and a fix for every finding, reports a value it could not resolve as unknown, and shares its severities and output with the listing checker. Then work through the rows of the two rules references that name no rule id; each has what rejects, how to detect it by hand and the fix. The items that most often block a release:

| Area | Apple | Google Play |
| --- | --- | --- |
| Build floor | Xcode 26 and a platform-26 SDK (since 2026-04-28); export compliance key; icon and launch screen | `targetSdk` 36 for new apps and updates (since 2026-08-31); Play Billing Library 8+ (same date); 16 KB page alignment for native libraries (since 2025-11-01); 64-bit for every ABI; `android:exported` on every component with an intent filter; no `debuggable` |
| Privacy | `PrivacyInfo.xcprivacy` with Required Reason APIs, tracking and collected data; specific purpose strings; ATT before any tracking SDK; privacy policy in Connect and in the app; account deletion that deletes (5.1.1(v)); consent before personal data reaches a third-party AI provider (5.1.2(i)) | Data safety form matching the app and every SDK; prominent disclosure before sensitive permissions; account deletion in-app and through a web URL; `AD_ID` permission and declaration with any ads SDK; privacy policy in Console and in the app |
| Permissions | Entitlements and background modes that match real features (2.4.5, 2.5.4); When In Use location unless the feature needs more | Restricted permissions (SMS and call log, all files access, background location, broad media access, package queries, install packages, accessibility, VPN, overlays, usage stats) each with an approved use case and declaration, or removed; a `FOREGROUND_SERVICE_<TYPE>` permission and a Console declaration per foreground service type |
| Business | StoreKit for digital goods with Restore Purchases; subscription screen with price hierarchy and both links; Terms of Use link in the description; external links only as the storefront allows (3.1.1(a)) | Play Billing for digital goods; subscription terms before purchase; ads that do not interrupt or hide consent |
| Design and completeness | Sign in with Apple or an equivalent next to any social login (4.8); no `UIWebView`, private API or downloaded code (2.5.1, 2.5.2); IPv6 (2.5.5); nothing hidden, no review detection, every feature flag disclosed (2.5.19); no placeholder, beta or debug content (2.1, 2.2) | Minimum functionality for WebView-only apps; no behaviour that differs between review and production; no misleading claims |

Read the code around every match before reporting it. A match in a comment, a test or a debug-only build is not a finding. A fact about the whole project (no account deletion anywhere) is one finding, not one per file. A `targetSdk` or a version you could not resolve is **unknown**.

## 4. Listing, declarations and review notes

1. **Pull the listing** with `fastlane deliver download_metadata`, `fastlane supply init`, `asc metadata pull`, or `eas metadata:pull`, or read the `fastlane/metadata` folder already in the repo. Run `node <skill-dir>/scripts/check-listing.mjs <path> --exit-code` for the field limits, other platforms named, placeholder text, pricing in the name, subscriptions without a Terms of Use link, emoji and capitals on Play, malformed URLs and incomplete review notes. Add `--check-urls` to open the privacy and support URLs.
2. **Read by hand** what a script cannot: screenshots show the app in use on this build for every device family; previews are screen captures only; creative assets carry no prices or claims (2.3.14); the age rating questionnaire is fully answered; the App Privacy answers and the Data safety form agree with the SDK list and the privacy policy; every Play App content declaration that applies is answered; availability excludes regions where the app is not licensed or legal.
3. **Write the review notes** with the six parts App Review asks new submissions for: a screen recording on a physical device, the purpose, access instructions with a demo account that lasts two weeks and has no two-factor prompt, the external services including AI providers and where the consent screen appears, the regional differences or a sentence confirming there are none, and regulated-industry documents. Name every feature flag that gates a user-facing feature and its state during review. On Play, the same credentials go into the App access declaration.
4. **Privacy declarations agree.** Build one inventory from the SDK manifests, the network calls and the backend, then check the privacy manifest, the App Privacy answers, the Data safety form and the privacy policy against it. The stricter store finds a mismatch.

[references/listing-and-review-notes.md](references/listing-and-review-notes.md) has the field tables and limits for both stores, where each layout keeps the files, the screenshot rules, the review notes template and the demo account rules.

## 5. Walk the flows on a device

On a device (a simulator is fine for most), with the release configuration and the demo account, walk and record: first launch signed out on a slow network and on the oldest supported OS; every permission prompt and its purpose string; sign-up, sign-in, account deletion, then a sign-in with the deleted credentials that must fail; every purchase, the subscription screen, Restore Purchases on a second device or after reinstall, the trial screen as an ineligible user; Sign in with Apple with Hide My Email; report and block in a UGC app; the AI consent screen before the first request and the rest of the app after declining; the app on an IPv6-only network. The recording doubles as the review recording.

Record each flow as `pass`, `fail` or `unknown` in the readiness record. When the project has an end-to-end framework (Maestro, Detox, XCUITest, Espresso), turn the walks that matter most into tests so they run before every release (section 7); a cloud device farm needs the user's approval before any build is uploaded to it. A failed flow is a **blocking** finding.

## 6. Report and verdict

- **Severity** describes the store's reaction, not the effort: **blocking** (rejection, upload or install failure near-certain), **likely** (the reviewer will reject or ask in most cases, or a dated requirement applies), **suggestion**, **unknown** (not observed). Every finding has the store, the rule cited, where (`file:line`, a manifest element, a Connect or Console field, a screen), what was observed, the fix, and how to verify it.
- **Verdict**: *ready to submit* only with zero blocking, zero unaccepted likely findings, and both the demo account and the privacy declarations verified. Otherwise *not ready* with a numbered fix list. Never call a scanner's pass a verdict.
- **Two halves**: code and configuration findings, then the manual checks. Write `store-readiness.json` with the manual checks, their status and who checked them, so the next preflight and CI can read it.
- Never put credentials in the report or the record.

[references/report-template.md](references/report-template.md) has the finding fields, the report skeleton, the readiness record shape and a ticket draft.

## 7. Fix, gate and submit

- **Fixes follow the base.** Ask before creating the branch, start with a failing test at the owning boundary (an architecture test that only `infrastructure/purchases` may import StoreKit; an end-to-end test that deletes an account and expects a failed sign-in), one PR per cause, `fix(<scope>): ...`. Store ids and URLs go through the config module and `.env.example`.
- **Gate CI.** Add a `store-preflight` job next to `verify`: `scan-project.mjs . --exit-code`, with `--merged-manifest` when the release build exists in the job, `check-listing.mjs ... --exit-code`, and the end-to-end flows for the claims a scan cannot prove. The IPA's embedded privacy manifests and the native library alignment stay a manual artifact check. Offer mutation testing on the code changed since the last release before the Release PR merges, as the base asks.
- **Submit after the release tag.** The store version is the release-please version and the build number comes from EAS or CI. TestFlight or the Play internal track first, then the review submission, then a phased or staged rollout you can pause. Each upload, submission, promotion and rollout change is shown to the user and run only on a yes.

[references/submission-ci-and-rejection.md](references/submission-ci-and-rejection.md) has the build and upload commands per platform and tool (xcodebuild, altool, fastlane, EAS, bundletool, Gradle Play Publisher), the CI job, and the over-the-air update rules.

## 8. After a rejection

1. Read the exact guideline or policy cited and the reviewer's observation; do not guess at a different problem.
2. Map it to the rule row and the app-type checklist, and classify it: Information Needed (answer in the Resolution Center, often without a new build), metadata rejected (fix the listing), binary rejected (fix, rebuild, resubmit), Play policy violation (fix and resubmit, or appeal).
3. Reproduce it on a device with the demo account. If you cannot, ask the reviewer for the steps in a short reply.
4. Fix the root cause on a `fix/<slug>` branch with a failing test first.
5. Draft the reply with specifics (what was wrong, what changed, where to see it, a fresh recording) and show it to the user before posting.
6. Resubmit only a changed build or changed metadata; never resubmit unchanged, never open a second developer account, never hide the feature during review.
7. Appeal only with evidence that the rule was applied wrongly. Log every rejection in `docs/store-rejections.md`.

[references/submission-ci-and-rejection.md](references/submission-ci-and-rejection.md) has the procedure in full, a Resolution Center reply template and the Play appeal shape.

## 9. The legal layer the stores do not review

Passing review does not make an app legal where it ships. The dated rules that most often bite, with the primary sources to verify and the advice to involve counsel, are in [references/submission-ci-and-rejection.md](references/submission-ci-and-rejection.md), section 3: the EU Digital Services Act trader status (enforced since 2025-02-17), the EU AI Act transparency duty for AI features (since 2026-08-02), the European Accessibility Act (since 2025-06-28), the Digital Markets Act alternative payment rules, the US state age-assurance laws answered with Apple's Declared Age Range API and Play's Age Signals API (Texas enforced since 2026-06-04), COPPA, state privacy laws, China mainland filings, and sanctions.

---

## References

| File | Read it when |
| --- | --- |
| [references/arg-base.md](references/arg-base.md) | a fix turns into a branch, a PR, a CI job or a release |
| [references/apple-app-store-rules.md](references/apple-app-store-rules.md) | checking an iOS or macOS app: the App Store Connect upload requirements, every guideline area with the scanner rule or the manual check for each row, Required Reason APIs, purpose strings, what a static read cannot prove |
| [references/google-play-rules.md](references/google-play-rules.md) | checking an Android app: the Console requirements with dates, the permissions that carry an obligation, user data and families, monetisation, listing, declarations per app type |
| [references/by-app-type.md](references/by-app-type.md) | the app sells subscriptions, hosts user content, targets children, touches health, finance, AI, VPN, games or gambling, ships on macOS, or uses React Native, Flutter, Capacitor, KMP, MAUI or Unity |
| [references/listing-and-review-notes.md](references/listing-and-review-notes.md) | writing or checking the listing, screenshots, declarations, review notes and demo account |
| [references/report-template.md](references/report-template.md) | writing the report, the readiness record or tickets |
| [references/submission-ci-and-rejection.md](references/submission-ci-and-rejection.md) | building, uploading and submitting, gating CI, the legal layer, answering a rejection |
| [scripts/scan-project.mjs](scripts/scan-project.mjs) | scanning the source, the configuration and the manifests for the rules a static read can detect; `--list-rules` prints the ids the references cite |
| [scripts/check-listing.mjs](scripts/check-listing.mjs) | checking the listing text of a fastlane, `asc` or EAS Metadata layout |

## Submission checklist

- [ ] Mode chosen; platforms, framework, app types, storefronts and what can be reached recorded; the rejection log and the previous readiness record read.
- [ ] `scan-project.mjs` run, with the merged manifest when a build exists, and the hand-read rows of both rules references applied; every match read in context before it became a finding.
- [ ] Build floors met: Xcode 26 SDK, export compliance; `targetSdk` 36, Play Billing 8+, 16 KB alignment, 64-bit, `android:exported`, no `debuggable`.
- [ ] Privacy manifest, purpose strings, ATT, App Privacy answers, Data safety form and privacy policy built from one inventory and agreeing with each other.
- [ ] Account deletion, Restore Purchases, Sign in with Apple, the subscription screen, the AI consent screen and the permission prompts walked on a device and recorded.
- [ ] Listing checked with `check-listing.mjs` and by hand; screenshots show the app in use; review notes carry the six parts; the demo account was tested today from a fresh device against production.
- [ ] Report written with severities and the rule cited on every finding; unknown rows listed with how to observe them; `store-readiness.json` written without credentials.
- [ ] Verdict given only as the rules of section 6 allow; dated requirements re-verified on the official pages.
- [ ] Fixes on branches with tests, a `store-preflight` CI job proposed, and every upload, submission, reply or rollout shown to the user and run only on a yes.

---

## About

This skill is maintained by **[ARG Software](https://arg.software)**. We use it to ship our own mobile products and our clients' apps through both stores. Need help getting an app approved, or a review of a rejection? Visit [arg.software](https://arg.software).
