# Report template and readiness record

The preflight ends with one report and one machine-readable readiness record. The report is for the people who decide to submit; the record is for the next preflight and for CI. Use plain hyphens, never em dashes, and `-` for an empty value. Never put credentials, tokens or private keys in either file; write "demo account present, tested on <date>" instead of the password.

## Finding record

Every finding, whether it came from `scan-project.mjs`, from `check-listing.mjs`, from a manual read or from a device walk, has the same fields (the two scripts emit them in this shape with `--json`):

| Field | Content |
| --- | --- |
| `id` | for a scan finding, the scanner's rule id (`scan-project.mjs --list-rules`), for example `apple-tracking-without-att` or `play-component-exported-missing`; for a listing, manual or device finding, `<store>-<area>-<slug>` coined in the report, for example `apple-listing-description-terms-link` or `both-device-account-deletion-fails` |
| `store` | `apple`, `play` or `both` |
| `rule` | the guideline or policy cited, for example `5.1.2(i)`, `Play Billing Library deprecation`, `Data safety` |
| `severity` | `blocking`, `likely`, `suggestion` or `unknown` (see below) |
| `where` | `file:line`, a manifest element, a Console or Connect field, or a screen in the app |
| `observed` | what you saw, quoted: the code, the plist value, the manifest line, the listing text, or what happened on the device |
| `why` | one sentence on why the store rejects or asks |
| `fix` | the concrete change, with code when short |
| `verify` | how to prove the fix: the command, the field to read, or the flow to walk |
| `source` | `scan-project`, `check-listing`, `manual`, `device` |

### Severity

| Severity | Meaning | Gate |
| --- | --- | --- |
| **blocking** | Rejection, upload failure or install failure is near-certain: a hard requirement with a passed date, a hard guideline the app violates, a missing required declaration | fails the preflight |
| **likely** | The reviewer will reject or ask for information in most cases, or a published requirement with a future date applies: a vague purpose string, a missing review note, a restricted permission without a declaration | fails the preflight unless the user accepts the risk in writing |
| **suggestion** | Improves the odds or avoids a later problem: a keyword duplicated in the name, debug logging, an unused background mode | reported, does not gate |
| **unknown** | Could not be observed: no build to inspect, no Connect or Console access, a flow not walked, a value resolved at build time | listed separately; the two checks that matter most (demo account, privacy declarations) may never stay unknown |

Severity is about the store's reaction, not about engineering effort. A one-line fix can be blocking.

## Verdict rules

- **Ready to submit**: zero blocking, zero likely (or each likely finding accepted by the user by name), and both the demo account and the privacy declarations verified, not unknown.
- **Not ready**: anything else. List the blocking findings as a numbered fix list.
- Never say "ready" because a scan or a lint printed a pass. A clean scan means its rules found nothing; it is one input.
- Code findings and manual checks are reported as two halves, because they are fixed by different people.

## Report skeleton

```markdown
# Store submission preflight: <app name> <version> (<build>)

**Verdict: Not ready** - 3 blocking, 4 likely, 6 suggestions, 2 unknown
Platforms: iOS 17+ (App Store), Android 10+ (Google Play). App type: subscriptions, social. Storefronts: worldwide except China mainland.
Preflight date: 2026-12-02. Rules verified against the stores' pages on 2026-12-02.

| Input | Result |
| --- | --- |
| scan-project.mjs . --merged-manifest build/merged/AndroidManifest.xml | 2 blocking, 3 likely, 5 suggestions, 2 unknown |
| check-listing.mjs fastlane/metadata | 1 blocking, 2 likely |
| Manual read (sections of the rules references applied) | 1 blocking, 1 likely |
| Device walk (iPhone 15, Pixel 8) | account deletion FAILED, restore purchases OK, ATT prompt OK |

## Fix first (blocking)

1. **Account deletion dead-ends** (both, Apple 5.1.1(v), Play Account deletion) - `src/features/settings/DeleteAccountScreen.tsx:41`
   Observed: the button calls `logout()`; no request reaches the backend; signing in again restores the account.
   Fix: call the `DELETE /v1/account` endpoint through the account port, sign out on success, and show the completion time. Add the web deletion URL to the Data safety form.
   Verify: delete a test account on a device, wait, try to sign in.
2. **targetSdk 34 is below API 36** (play, Target API level) - `app/build.gradle.kts:12`
   ...
3. **Subscription description has no Terms of Use link** (apple, 3.1.2) - `fastlane/metadata/en-US/description.txt`
   ...

## Likely

4. ...

## Suggestions

8. ...

## Unknown (could not be observed)

| Check | Why unknown | How to observe |
| --- | --- | --- |
| Data safety form matches the SDK list | no Play Console access | compare the form with the SDK list in `docs/privacy-inventory.md` |
| 16 KB alignment of `libhermes.so` | no AAB in this run | build the AAB and read the App bundle explorer |

## Manual checks (readiness record)

12 of 14 checks passed, 1 failed (account deletion), 1 unknown (Data safety). See `store-readiness.json`.

## What the reviewer will see

Demo account: present, tested 2026-12-02 from a fresh device. Review notes: six sections present. Screen recording: hosted, 4 min.
```

## Readiness record

Write `store-readiness.json` next to the report (and commit it to the app repo under `docs/` when the team wants history). It records the checks a scanner cannot see, so the next run and CI can read them.

```json
{
  "app": "Example",
  "version": "2.4.0",
  "build": "412",
  "preflightDate": "2026-12-02",
  "rulesVerifiedOn": "2026-12-02",
  "platforms": ["ios", "android"],
  "appTypes": ["subscriptions", "social"],
  "checks": [
    {
      "id": "demo-account-live",
      "status": "pass",
      "checkedOn": "2026-12-02",
      "checkedBy": "release manager",
      "note": "signed in from a fresh device; expires 2027-01-15; no 2FA"
    },
    {
      "id": "privacy-declarations-agree",
      "status": "unknown",
      "note": "Data safety form not readable from this machine; compare with docs/privacy-inventory.md"
    },
    {
      "id": "account-deletion-works",
      "status": "fail",
      "note": "button signs out only; see finding 1"
    },
    { "id": "review-notes-complete", "status": "pass" },
    { "id": "screenshots-show-app-in-use", "status": "pass" },
    { "id": "backend-production-live", "status": "pass" },
    { "id": "iap-products-attached-and-tested", "status": "pass" },
    { "id": "age-rating-answered", "status": "pass" },
    { "id": "export-compliance-declared", "status": "pass" },
    { "id": "play-closed-test-complete", "status": "not-applicable", "note": "organisation account" },
    { "id": "flows-walked-on-device", "status": "pass", "note": "iPhone 15 iOS 26.1, Pixel 8 Android 16" }
  ],
  "acceptedRisks": [
    { "findingId": "apple-metadata-keyword-duplicate", "acceptedBy": "product owner", "on": "2026-12-02", "reason": "launch keyword strategy" }
  ]
}
```

Statuses are `pass`, `fail`, `unknown` and `not-applicable`. A `not-applicable` entry carries a `note` with the reason. The two checks `demo-account-live` and `privacy-declarations-agree` can never be `not-applicable`.

## Comparing with the previous preflight

When a `store-readiness.json` and a report exist from the previous version, add a short table: findings closed, findings still open, new findings, and checks whose status changed. Read every change as "this run relative to the previous run".

## Ticket draft

When the user wants tickets, one per blocking or likely finding:

```markdown
**Title:** Make account deletion delete the account
**Store rule:** Apple 5.1.1(v); Google Play Account deletion policy
**Observed:** DeleteAccountScreen calls logout() only; signing in again restores the account
**Why:** both stores reject apps that create accounts without a working deletion path
**Acceptance criteria:**
- deleting the account removes the user and their content on the backend
- signing in with the deleted credentials fails
- the web deletion URL is live and entered in the Data safety form
- the flow appears in the review screen recording
```
