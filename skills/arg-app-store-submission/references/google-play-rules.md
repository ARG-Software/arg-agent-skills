# Google Play rules: what to check and how

Google Play enforces two things at once: the **Developer Program Policies** (content, privacy, permissions, monetisation, listing) and the **Play Console requirements** (target API level, Play Billing version, native library alignment, declarations, testing and account rules). A violation of either blocks the release. Repeated or serious violations escalate from rejection to removal, then suspension, then account termination, and resubmitting an unchanged build counts against the account. Dated facts below were last checked on 2026-12-02; the authoritative pages are the [Play policy centre](https://support.google.com/googleplay/android-developer/topic/9858052) and the [policy deadlines table](https://support.google.com/googleplay/android-developer/table/12921780).

`node <skill-dir>/scripts/scan-project.mjs <project-dir>` reads the source manifest and the Gradle files, which is the pre-merge view, and reports the rows below that name a rule id (`--list-rules` prints them). Library manifests add permissions and components at build time, so a clean source scan is not a clean merged manifest. When a build exists, pass `--merged-manifest app/build/intermediates/merged_manifests/release/AndroidManifest.xml`, or read `aapt2 dump badging app-release.apk` or `bundletool dump manifest --bundle app-release.aab` by hand. A value the scan could not resolve (a `targetSdk` from a version catalog or a convention plugin) is **unknown**, never a pass.

## Requirements that block the release

| Requirement | Since | What to check | Fix |
| --- | --- | --- | --- |
| New apps and updates target Android 16 (API 36) or higher; apps already published must target at least API 35 to stay visible to new users on newer devices. Wear OS, Android TV, Android Automotive and XR have their own schedule | 2026-08-31 (an extension to 2026-11-01 could be requested) | `scan-project.mjs` rule `play-target-sdk`, which resolves Gradle variables, the version catalog, `gradle.properties` and `expo-build-properties`; a Flutter default follows the installed SDK and is reported as unknown | Raise `targetSdk`, re-test the behaviour changes of the new API level |
| Play Billing Library 8 or higher for new apps and updates (version 8 is supported until 2027-08-31) | 2026-08-31 (extension to 2026-11-01 was available) | `scan-project.mjs` rule `play-billing-library-version`; RevenueCat, Qonversion and Adapty bundle the library, so check their release notes; the merged manifest carries `com.google.android.play.billingclient.version` | Upgrade through version 8 first; there is no direct 7 to 9 migration |
| 16 KB memory page support for apps targeting Android 15+ that ship native code | 2025-11-01 | Play Console, App bundle explorer; `zipalign -c -P 16 -v 4 app-release.apk`; check ELF `LOAD` alignment of `arm64-v8a` libraries | Update native dependencies and the NDK toolchain, rebuild with 16 KB alignment |
| Every 32-bit ABI ships with its 64-bit counterpart (`armeabi-v7a` with `arm64-v8a`, `x86` with `x86_64`) | 2019-08-01 | `unzip -l app-release.aab \| grep "lib/"` | Add the 64-bit ABIs or drop the 32-bit ones |
| `android:exported` set explicitly on every activity, service and receiver with an intent filter (API 31+). Missing it fails the install | 2021 | `scan-project.mjs` rule `play-component-exported-missing`, on the merged manifest when it is passed | Add `android:exported="true"` or `"false"`, choosing `false` unless another app must start it |
| No `android:debuggable="true"` in the release manifest | long-standing | `scan-project.mjs` rule `play-debuggable` | Let the build type control it |
| Android App Bundle for new apps; compressed download size of the base plus install-time modules under 200 MB | 2021-08 | `bundletool build-apks` then `bundletool get-size total` | Play Asset Delivery or on-demand feature modules |
| Play App Signing enrolled; the upload key is the only key in CI | long-standing | Play Console, App integrity | Enrol; rotate a leaked upload key through Console |
| Developer account verified (identity, address, phone; a D-U-N-S number for an organisation). Some categories such as financial services, health, VPN and government require an organisation account and extra declarations | rolling | Play Console, Account details | Complete verification weeks before the first release |
| Android developer verification: every package name registered to a verified developer for installs on certified devices, started in Brazil, Indonesia, Singapore and Thailand, with a wider rollout announced for 2027 | 2026-08-26 | Play Console and the Android Developer Console | Register every package name you distribute |
| New personal developer accounts run a closed test with at least 12 testers opted in continuously for 14 days before applying for production | 2023-11-13 | Play Console, Testing, Closed testing | Plan the two weeks into the release schedule |
| Content rating questionnaire (IARC) complete; unrated apps are removed | long-standing | Play Console, App content | Answer it for every release |
| Data safety form complete and matching the runtime behaviour of the app and every SDK | 2022-07-20 | Play Console, App content, Data safety; compare with the SDK list and the network calls | Fix the form or the app until they agree. This is the most common Play rejection |
| Privacy policy URL in Console and reachable from inside the app | long-standing | Play Console, App content; `grep -rniE "privacy" <settings screen>` | Publish and link it |
| Account deletion declared with an in-app flow and a web URL that works without reinstalling, when the app lets users create accounts | 2024 | `scan-project.mjs` rule `both-account-without-deletion`; then confirm the web deletion URL by hand | Ship both paths and enter the URL in the Data safety section |
| App content declarations answered: ads, target audience and content, news apps, government apps, financial features, health apps, VPN, foreground service types, photo and video permissions, all files access, COVID-19 apps, app access (test credentials) | long-standing | Play Console, App content | Answer each that applies before submitting |

## Permissions that carry an obligation

Each row needs an approved use case, a Console declaration, a demo video, or a replacement API. `scan-project.mjs` reports them as `play-restricted-permission`, `play-foreground-service-permissions`, `play-ad-id-permission-missing` and `play-cleartext-traffic`, on the merged manifest when it is passed; exact alarms and Health Connect permissions are read by hand.

| Permission | Policy | What Play expects | Replace with |
| --- | --- | --- | --- |
| `READ_SMS`, `SEND_SMS`, `RECEIVE_SMS`, `RECEIVE_MMS`, `RECEIVE_WAP_PUSH`, `WRITE_SMS` | SMS and Call Log | A core use case from the approved list and the Permissions Declaration Form; one-time passwords do not qualify | SMS Retriever API, SMS User Consent API |
| `READ_CALL_LOG`, `WRITE_CALL_LOG`, `PROCESS_OUTGOING_CALLS` | SMS and Call Log | Approved core use case; account verification by phone call stopped being a permitted use in the July 2026 policy round | Digital Credentials API, SMS Retriever |
| `MANAGE_EXTERNAL_STORAGE` | All files access | Only file managers, backup tools and similar core purposes, with the declaration | Storage Access Framework, MediaStore, scoped storage |
| `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO` (API 33+) | Photo and Video Permissions | Only when the system photo picker cannot serve the core feature (a gallery, a photo editor); a declaration is required; an avatar picker does not qualify | Android Photo Picker |
| `QUERY_ALL_PACKAGES` | Package visibility | Launchers, antivirus, accessibility and similar; a declaration | A `<queries>` element naming the packages or intents |
| `REQUEST_INSTALL_PACKAGES` | Device and Network Abuse | App stores, enterprise management, file managers with a declaration; read as off-Play code distribution otherwise | Remove |
| `ACCESS_BACKGROUND_LOCATION` | Location | Clear user benefit, prominent disclosure, in-app consent, and a video of the feature; reviewed individually and often over several rounds | Foreground location, geofencing through the Geofence API |
| `BIND_ACCESSIBILITY_SERVICE` (on the service, not `<uses-permission>`) | Accessibility | Only to help users with disabilities, disclosed in the listing and in the app; automation, overlays or ad interaction through it leads to suspension | Purpose-built APIs |
| `BIND_VPN_SERVICE` (on the service) | VPN Service | VPN as the core purpose and the VPN declaration; no traffic redirection for analytics or ads | Remove |
| `BIND_DEVICE_ADMIN` (on the receiver) | Device admin | Genuine device or family management | Remove |
| `SYSTEM_ALERT_WINDOW` | Overlays | Never over consent prompts or system UI | In-app UI, notifications, picture-in-picture |
| `PACKAGE_USAGE_STATS` | User Data | Prominent disclosure and consent before collection, plus the Data safety declaration | Remove when not core |
| `READ_CONTACTS`, `WRITE_CONTACTS` | User Data, and the Contacts Permissions policy announced for 2027 | Prominent disclosure and the Data safety declaration today; from the policy date, only when the system contact picker is insufficient | Contact picker |
| `USE_EXACT_ALARM`, `SCHEDULE_EXACT_ALARM` | Exact alarms | Only alarm clocks, timers and calendars for `USE_EXACT_ALARM` | `setWindow`, WorkManager |
| `FOREGROUND_SERVICE` plus a `FOREGROUND_SERVICE_<TYPE>` permission for every `foregroundServiceType` (API 34+), and a Console declaration per type with a video; `specialUse` needs a written justification | Foreground services | A type declared without its permission throws at `startForeground()` on every current device; geofencing stops being an approved use case in January 2027 | A defined type, WorkManager, the Geofence API |
| `com.google.android.gms.permission.AD_ID` | Advertising ID | Required on API 33+ for any ads or attribution SDK; without it the id is all zeros; declare the use in Console | Add it when an ads SDK is present |
| Health Connect permissions | Health apps | The Health apps declaration, a core-function justification per permission, and no use for ads | Remove unused permissions |
| `android:usesCleartextTraffic="true"` | User Data | Personal and sensitive data must travel encrypted | HTTPS; a network security config for named legacy hosts |

## User data, privacy and families

- **Prominent disclosure and consent.** Collection of personal or sensitive data not covered by the app's core functionality, and anything collected in the background, needs an in-app disclosure that names the data and the purpose, shown before the runtime permission request, with an affirmative action. A privacy policy link alone is not a disclosure.
- **The Data safety form is a contract.** Every data type the app or an SDK collects or shares, whether it is encrypted in transit, whether users can request deletion, and whether collection is optional. Google's SDK index lists what common SDKs collect. A mismatch found at review or later is a policy violation.
- **Account deletion.** In the app and through a web link that works without reinstalling. Deactivation or freezing does not count. Data must be deleted, except what security, fraud prevention or regulation requires.
- **Families.** Set the target audience honestly. An app that targets children, or children and adults, follows the Families policy: only self-certified ad SDKs, no personal identifiers to third parties, no inappropriate content, and an anonymous or random chat app may not target children (since 2026-08-26). Age-restricted content and functionality rules extend to anonymous and random chat apps.
- **Advertising ID.** Declare its use, never link it to personal information without consent, respect resets and the "delete advertising id" signal, and request `AD_ID` on API 33+.
- **Age signals.** Where a regional law requires age assurance (Brazil, several US states), Play's Age Signals API provides the age category. Use it only for age assurance, never for ads, profiling or analytics.
- **Deceptive behaviour.** No misleading claims, no hidden functionality, no behaviour that differs between review and production, no changes to the app's purpose through a server flag.

## Monetisation and ads

- **Play Billing** for in-app digital goods, subscriptions and credits. External payment is allowed for physical goods and services, and under regional programs (the EU external offers program and user-choice billing where Play offers them) with their declarations. Donations to non-profits may use external payment under the policy's conditions.
- **Subscriptions** show the price, the period, what the user gets, how to cancel, and the trial or introductory terms before purchase. Cancellation stays easy; no dark patterns.
- **Ads** must not interrupt unexpectedly at launch or mid-task, must be closable after a short interval, must not show behind consent prompts, and must follow the Families rules for children. Full-screen interstitials appear only at natural breaks.
- **Loot boxes** disclose odds before purchase.
- **No** charging for OS features, no pay-to-remove-malware behaviour, no "pay to unlock an ad-free experience you forced".

## Store listing

| Field | Limit | Rules |
| --- | --- | --- |
| Title | 30 | No excessive capitalisation outside the brand, no emoji, no repeated punctuation, no performance or ranking claims ("#1", "best"), no price words such as "free" or "sale" |
| Short description | 80 | Same rules; describe the app, not a promotion |
| Full description | 4000 | Accurate, no keyword repetition, no unattributed testimonials, no misleading claims; mention of other platforms is allowed but keep it accurate |
| Release notes | 500 per locale | What changed |
| Screenshots | 2 to 8 per device type, 16:9 or 9:16, 320 to 3840 px | The app in use on this build; no misleading edits |
| Feature graphic | 1024 x 500 | Required to be considered for promotion; no device frames needed |
| Icon | 512 x 512 PNG | Matches the in-app icon |
| Contact | email required; website and phone optional | Reachable |

Run `node <skill-dir>/scripts/check-listing.mjs fastlane/metadata/android --store play` for the text limits and the common metadata findings.

## Apps that need a declaration or licence before review

| App type | Play requirement |
| --- | --- |
| Health, fitness, medical | Health apps declaration; Health Connect justification per permission; organisation account; regulated-device labelling or a clear disclaimer |
| Financial services, loans, crypto, trading | Financial features declaration; licences for the countries served; personal loans must meet the policy's APR and term limits; organisation account |
| Government | Verified government relationship |
| News | News apps declaration; publisher information |
| VPN | VPN declaration; `VpnService` only as the core purpose |
| Real-money gambling, lotteries, betting | Country list, licences per country, age gate, free download, geo-restriction; Brazil needs the SPA licence |
| Generative AI | In-app reporting and flagging of offensive output, filtering, no nonconsensual intimate imagery, honest age rating, and the AI-generated content policy; EU users get an AI disclosure (see the legal layer) |
| Dating, social, chat | Child Safety Standards: published standards, in-app reporting, a point of contact, CSAM reporting where the law requires it |
| Apps for children | Families policy, certified ad SDKs, target audience declaration |
| Accessibility services | `IsAccessibilityTool` and a prominent disclosure |

## After a rejection or a removal

Google's message names the policy and usually quotes the offending element. Fix exactly that, then re-submit through the Console. If you believe the decision is wrong, use the appeal link in the Policy status page with specific evidence (screenshots, the manifest line, the Data safety entry). Do not upload a new build that changes nothing, and do not create a second developer account to get around an enforcement: both move the account toward termination. The full procedure is in [submission-ci-and-rejection.md](submission-ci-and-rejection.md).
