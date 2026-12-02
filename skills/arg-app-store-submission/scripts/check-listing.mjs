#!/usr/bin/env node
// Checks store listing text against the Apple App Store and Google Play field limits and the common
// metadata rejections (other platforms named, placeholder text, pricing in the name, subscriptions
// without a Terms of Use link, emoji and capitals on Play, malformed URLs, incomplete review notes).
// No dependencies; Node 18+. The finding shape, severities and exit codes are shared with scan-project.mjs
// through lib/findings.mjs.
//
//   node check-listing.mjs <path> [--store apple|play|auto] [--check-urls] [--json] [--exit-code]
//
// <path> is a fastlane metadata folder (deliver and/or supply layout), an `asc metadata pull` folder,
// or an EAS Metadata store.config.json. JSON input is read best-effort by key name.
// A field that cannot be found is reported as unknown, never as a pass.
// --exit-code exits 1 on any blocking or likely finding, and 2 when nothing recognisable was found.
import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { countBySeverity, exitCodeFor, parseFlags, printFindings, readText, sortFindings } from "./lib/findings.mjs";

const USAGE = "Usage: node check-listing.mjs <path> [--store apple|play|auto] [--check-urls] [--json] [--exit-code]";
const LOCALE_PATTERN = /^(default|[a-z]{2}(-[A-Z]{2}|-[A-Z][a-z]{3}(-[A-Z]{2})?)?)$/;
const SKIPPED_DIRECTORIES = new Set(["images", "screenshots", "node_modules", ".git", "trade_representative_contact_information"]);
const MAX_DEPTH = 5;
const URL_TIMEOUT_MILLISECONDS = 8000;
const MAX_CAPITALISED_WORDS_SHOWN = 3;
const CAPITALISED_WORDS_THRESHOLD = 5;

const APPLE_LIMITS = { name: 30, subtitle: 30, promotional_text: 170, description: 4000, keywords: 100, release_notes: 4000 };
const PLAY_LIMITS = { title: 30, short_description: 80, full_description: 4000, changelog: 500 };
const APPLE_TEXT_FIELDS = ["name", "subtitle", "promotional_text", "description", "keywords", "release_notes"];
const PLAY_TEXT_FIELDS = ["title", "short_description", "full_description", "changelog"];
const URL_FIELDS = ["privacy_url", "support_url", "marketing_url"];
const APPLE_REQUIRED = ["name", "description", "privacy_url", "support_url"];
const PLAY_REQUIRED = ["title", "short_description", "full_description"];

const APPLE_FILE_FIELDS = {
  "name.txt": "name", "subtitle.txt": "subtitle", "promotional_text.txt": "promotional_text", "description.txt": "description",
  "keywords.txt": "keywords", "release_notes.txt": "release_notes", "privacy_url.txt": "privacy_url",
  "support_url.txt": "support_url", "marketing_url.txt": "marketing_url",
};
const PLAY_FILE_FIELDS = { "title.txt": "title", "short_description.txt": "short_description", "full_description.txt": "full_description", "video.txt": "video" };
const REVIEW_FILE_FIELDS = { "notes.txt": "review_notes", "demo_user.txt": "demo_user", "demo_password.txt": "demo_password", "phone_number.txt": "phone_number" };

// JSON keys are matched after lowercasing and dropping every non-alphanumeric character, so
// `privacyPolicyUrl`, `privacy_url` and `privacy-policy-url` all land on the same field.
const JSON_KEY_FIELDS = {
  apple: {
    name: "name", title: "name", subtitle: "subtitle", description: "description", keywords: "keywords",
    promotionaltext: "promotional_text", promotext: "promotional_text", whatsnew: "release_notes", releasenotes: "release_notes",
    privacypolicyurl: "privacy_url", privacyurl: "privacy_url", supporturl: "support_url", marketingurl: "marketing_url",
    notes: "review_notes", reviewnotes: "review_notes", demouser: "demo_user", demousername: "demo_user",
    demopassword: "demo_password", phone: "phone_number", phonenumber: "phone_number",
  },
  play: {
    title: "title", name: "title", shortdescription: "short_description", fulldescription: "full_description",
    description: "full_description", changelog: "changelog", releasenotes: "changelog", whatsnew: "changelog", video: "video",
  },
};

const PLACEHOLDER_PATTERN = /\b(lorem ipsum|coming soon|under construction|tbd|todo|insert text here)\b|\[(your|app|insert|placeholder)[^\]]*\]|\{\{/i;
const OTHER_PLATFORM_PATTERN = /\b(android|google play|play store|galaxy store|huawei|appgallery|amazon appstore|windows (phone|store)|microsoft store|apk|sideload(ing|ed)?|altstore|epic games store|aptoide|setapp)\b/i;
const APPLE_TRADEMARK_PATTERN = /\b(iphone|ipad|ipod|macbook|imac|apple watch|apple tv|vision pro|imessage|facetime|siri|airdrop|icloud|app store)\b/i;
const PRICE_PATTERN = /([$€£]\s?\d|\d\s?[$€£]|\b\d+\s?% off\b|\b(sale|discount|cheapest|promo code)\b)/i;
const FREE_PATTERN = /\bfree\b/i;
const SUBSCRIPTION_PATTERN = /\b(subscription|subscribe|auto-?renew(s|al|ing)?|renews automatically|free trial)\b/i;
const TERMS_PATTERN = /\b(terms of (use|service)|eula|end[- ]user licen[cs]e)\b/i;
const BETA_PATTERN = /\b(beta|test version|preview build|demo version)\b/i;
const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;
const REPEATED_PUNCTUATION_PATTERN = /[!?]{2,}/;
const RANKING_CLAIM_PATTERN = /(#\s?1\b|\bnumber one\b|\bbest\b.{0,20}\bapp\b|\btop[- ]rated\b|\baward[- ]winning\b)/i;
const CAPITALISED_WORD_PATTERN = /\b[A-Z]{4,}\b/g;
const URL_PATTERN = /^https?:\/\/\S+$/i;
const ANY_URL_PATTERN = /https?:\/\/\S+/i;
const RECORDING_PATTERN = /\b(recording|video|screen capture|screencast)\b/i;
const CREDENTIALS_PATTERN = /\b(password|credentials|demo account|test account|username|no (login|sign-?in|account))\b/i;

// ---------------------------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------------------------

function normaliseJsonKey(key) {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function makeEntry(store, locale, field, value, file) {
  return { store, locale, field, value, file };
}

/** Walks a parsed JSON document and collects every string that maps to a known listing field. */
function collectJsonEntries(value, keyPath, context, entries) {
  if (Array.isArray(value)) {
    if (value.length > 0 && value.every((item) => typeof item === "string")) addJsonEntry(keyPath, value.join(","), context, entries);
    else value.forEach((item) => collectJsonEntries(item, keyPath, context, entries));
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) collectJsonEntries(child, [...keyPath, key], context, entries);
    return;
  }
  if (typeof value === "string") addJsonEntry(keyPath, value, context, entries);
}

function addJsonEntry(keyPath, value, context, entries) {
  if (keyPath.length === 0) return;
  const store = keyPath.some((key) => /^(android|play|googleplay|google_play)$/i.test(key)) ? "play" : context.defaultStore;
  const locale = [...keyPath].reverse().find((key) => LOCALE_PATTERN.test(key)) ?? context.fileLocale ?? "-";
  const field = JSON_KEY_FIELDS[store][normaliseJsonKey(keyPath[keyPath.length - 1])];
  if (field) entries.push(makeEntry(store, locale, field, value, context.file));
}

function loadJsonFile(file, defaultStore, entries, layouts, warnings) {
  let parsed;
  try {
    parsed = JSON.parse(readText(file));
  } catch (error) {
    warnings.push(`${file}: not valid JSON (${error.message})`);
    return;
  }
  const fileLocale = LOCALE_PATTERN.test(basename(file, ".json")) ? basename(file, ".json") : undefined;
  const before = entries.length;
  collectJsonEntries(parsed, [], { defaultStore, fileLocale, file }, entries);
  if (entries.length > before) layouts.add("json");
}

function loadTextFile(file, directoryName, entries, layouts) {
  const name = basename(file).toLowerCase();
  const locale = LOCALE_PATTERN.test(directoryName) ? directoryName : directoryName === "review_information" ? "-" : directoryName;
  if (name in PLAY_FILE_FIELDS) {
    entries.push(makeEntry("play", locale, PLAY_FILE_FIELDS[name], readText(file), file));
    layouts.add("fastlane-supply");
  } else if (name in APPLE_FILE_FIELDS) {
    entries.push(makeEntry("apple", locale, APPLE_FILE_FIELDS[name], readText(file), file));
    layouts.add("fastlane-deliver");
  } else if (name in REVIEW_FILE_FIELDS) {
    entries.push(makeEntry("apple", "-", REVIEW_FILE_FIELDS[name], readText(file), file));
    layouts.add("fastlane-deliver");
  }
}

function loadDirectory(directory, defaultStore, depth, entries, layouts, warnings) {
  if (depth > MAX_DEPTH) return;
  const directoryName = basename(directory);
  const parentIsChangelogs = directoryName === "changelogs";
  for (const child of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, child.name);
    if (child.isDirectory()) {
      if (SKIPPED_DIRECTORIES.has(child.name)) continue;
      const childStore = child.name === "android" ? "play" : defaultStore;
      loadDirectory(path, childStore, depth + 1, entries, layouts, warnings);
      continue;
    }
    const extension = extname(child.name).toLowerCase();
    if (extension === ".json") loadJsonFile(path, defaultStore, entries, layouts, warnings);
    else if (extension === ".txt" && parentIsChangelogs) {
      const locale = basename(join(directory, ".."));
      entries.push(makeEntry("play", LOCALE_PATTERN.test(locale) ? locale : "-", "changelog", readText(path), path));
      layouts.add("fastlane-supply");
    } else if (extension === ".txt") loadTextFile(path, directoryName, entries, layouts);
  }
}

/** Loads every listing entry under `path`. Returns the entries, the layouts recognised, and warnings. */
export function loadListing(path, defaultStore = "apple") {
  const entries = [];
  const layouts = new Set();
  const warnings = [];
  if (!existsSync(path)) {
    warnings.push(`${path}: does not exist`);
    return { entries, layouts, warnings };
  }
  if (statSync(path).isDirectory()) loadDirectory(path, defaultStore, 0, entries, layouts, warnings);
  else if (extname(path).toLowerCase() === ".json") loadJsonFile(path, defaultStore, entries, layouts, warnings);
  else if (extname(path).toLowerCase() === ".txt") loadTextFile(path, basename(join(path, "..")), entries, layouts);
  else warnings.push(`${path}: not a folder, a .json file or a .txt file`);
  return { entries, layouts, warnings };
}

// ---------------------------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------------------------

function finding(entry, severity, rule, message, fix) {
  return { severity, store: entry.store, rule, where: `${entry.locale} ${entry.field}`, locale: entry.locale, field: entry.field, file: entry.file, message, fix };
}

function characterCount(value) {
  return [...value].length;
}

/** Limits, placeholders, platform names, trademarks, pricing and beta wording, one entry at a time. */
function checkEntry(entry) {
  const findings = [];
  const { store, field, value } = entry;
  const limits = store === "apple" ? APPLE_LIMITS : PLAY_LIMITS;
  const textFields = store === "apple" ? APPLE_TEXT_FIELDS : PLAY_TEXT_FIELDS;
  const storeName = store === "apple" ? "App Store" : "Google Play";

  if (field in limits && characterCount(value) > limits[field]) {
    findings.push(finding(entry, "blocking", `${storeName} ${field.replace(/_/g, " ")} limit`,
      `${characterCount(value)} characters; the limit is ${limits[field]}.`, `Shorten the ${field.replace(/_/g, " ")} to ${limits[field]} characters or fewer.`));
  }
  if ((textFields.includes(field) || field in limits) && value.length === 0) {
    findings.push(finding(entry, "blocking", `${storeName} metadata`, "The field is present but empty.", "Fill it in or remove the file so the current store value is kept."));
  }
  if (textFields.includes(field) && PLACEHOLDER_PATTERN.test(value)) {
    findings.push(finding(entry, "blocking", store === "apple" ? "Apple 2.1" : "Google Play Metadata policy",
      `Placeholder text: "${value.match(PLACEHOLDER_PATTERN)[0]}".`, "Replace it with final copy."));
  }
  if (field === "review_notes" && PLACEHOLDER_PATTERN.test(value)) {
    findings.push(finding(entry, "likely", "Apple 2.1", `Placeholder text in the review notes: "${value.match(PLACEHOLDER_PATTERN)[0]}".`, "Fill the notes in before submitting."));
  }

  if (store === "apple") {
    if (textFields.includes(field) && OTHER_PLATFORM_PATTERN.test(value)) {
      findings.push(finding(entry, "likely", "Apple 2.3.10", `Mentions another platform or marketplace: "${value.match(OTHER_PLATFORM_PATTERN)[0]}".`,
        "Remove the reference or make it generic, for example \"your previous device\"."));
    }
    if (["name", "subtitle"].includes(field) && APPLE_TRADEMARK_PATTERN.test(value)) {
      findings.push(finding(entry, "likely", "Apple 5.2.5", `Apple trademark in the ${field}: "${value.match(APPLE_TRADEMARK_PATTERN)[0]}".`, "Remove the Apple product or service name."));
    }
    if (field === "keywords" && APPLE_TRADEMARK_PATTERN.test(value)) {
      findings.push(finding(entry, "suggestion", "Apple 2.3.7", `Apple term in the keywords: "${value.match(APPLE_TRADEMARK_PATTERN)[0]}"; it adds nothing and can be flagged.`, "Use the characters for a keyword that describes the app."));
    }
    if (["name", "subtitle", "keywords"].includes(field) && PRICE_PATTERN.test(value)) {
      findings.push(finding(entry, "likely", "Apple 2.3.7", `Pricing information in the ${field}: "${value.match(PRICE_PATTERN)[0]}".`, "Keep prices out of the name, subtitle and keywords."));
    }
    if (["name", "subtitle"].includes(field) && FREE_PATTERN.test(value)) {
      findings.push(finding(entry, "suggestion", "Apple 2.3.7", `"Free" in the ${field} reads as pricing information.`, "Describe what the app does instead."));
    }
    if (["name", "subtitle"].includes(field) && BETA_PATTERN.test(value)) {
      findings.push(finding(entry, "likely", "Apple 2.2", `Beta or demo wording in the ${field}: "${value.match(BETA_PATTERN)[0]}".`, "Betas go through TestFlight; the App Store takes final versions."));
    }
    if (["description", "release_notes", "promotional_text"].includes(field) && BETA_PATTERN.test(value)) {
      findings.push(finding(entry, "suggestion", "Apple 2.2", `Beta or demo wording in the ${field}: "${value.match(BETA_PATTERN)[0]}".`, "Check that the app is not presented as a beta or a demo."));
    }
    if (field === "keywords") findings.push(...checkKeywords(entry));
    if (field === "phone_number" && value.length > 0 && !/^\+\d[\d\s().-]{5,}$/.test(value)) {
      findings.push(finding(entry, "suggestion", "App Store Connect review contact", `Phone number "${value}" is not in international format.`, "Use the country code, for example +351 912 345 678."));
    }
  }

  if (store === "play") {
    if (["title", "short_description"].includes(field) && EMOJI_PATTERN.test(value)) {
      findings.push(finding(entry, "likely", "Google Play Metadata policy", `Emoji in the ${field.replace(/_/g, " ")}.`, "Remove emoji and special characters from the title and short description."));
    }
    if (field === "full_description" && EMOJI_PATTERN.test(value)) {
      findings.push(finding(entry, "suggestion", "Google Play Metadata policy", "Emoji in the full description.", "Keep decorative characters out of the listing."));
    }
    const capitalisedWords = (value.match(CAPITALISED_WORD_PATTERN) ?? []).filter((word) => !/^(HTTPS?|HTML|JSON|PDF|GPS|USB|WIFI|VPN|SMS|API)$/.test(word));
    if (["title", "short_description"].includes(field) && capitalisedWords.length > 0) {
      findings.push(finding(entry, "suggestion", "Google Play Metadata policy", `All-capital words in the ${field.replace(/_/g, " ")}: ${capitalisedWords.slice(0, MAX_CAPITALISED_WORDS_SHOWN).join(", ")}.`, "Use capitals only for the brand name."));
    }
    if (field === "full_description" && capitalisedWords.length >= CAPITALISED_WORDS_THRESHOLD) {
      findings.push(finding(entry, "suggestion", "Google Play Metadata policy", `${capitalisedWords.length} all-capital words in the full description.`, "Use sentence case."));
    }
    if (PLAY_TEXT_FIELDS.includes(field) && REPEATED_PUNCTUATION_PATTERN.test(value)) {
      findings.push(finding(entry, "suggestion", "Google Play Metadata policy", "Repeated punctuation.", "One exclamation or question mark at most."));
    }
    if (PLAY_TEXT_FIELDS.includes(field) && RANKING_CLAIM_PATTERN.test(value)) {
      findings.push(finding(entry, "suggestion", "Google Play Metadata policy", `Ranking or performance claim: "${value.match(RANKING_CLAIM_PATTERN)[0]}".`, "Remove claims the listing cannot verify."));
    }
    if (field === "video" && value.length > 0 && !/^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(value)) {
      findings.push(finding(entry, "suggestion", "Google Play store listing", "The promo video is not a YouTube URL.", "Play accepts YouTube links only."));
    }
  }

  if (URL_FIELDS.includes(field) && value.length > 0) {
    if (!URL_PATTERN.test(value)) {
      findings.push(finding(entry, "blocking", `${storeName} metadata`, `"${value}" is not a valid URL.`, "Use a full https:// URL."));
    } else if (/^http:\/\//i.test(value)) {
      findings.push(finding(entry, "suggestion", `${storeName} metadata`, "The URL uses http, not https.", "Serve the page over https."));
    }
  }
  return findings;
}

function checkKeywords(entry) {
  const findings = [];
  const keywords = entry.value.split(",").map((keyword) => keyword.trim().toLowerCase()).filter((keyword) => keyword.length > 0);
  const seen = new Set();
  const duplicates = new Set();
  for (const keyword of keywords) (seen.has(keyword) ? duplicates : seen).add(keyword);
  if (duplicates.size > 0) {
    findings.push(finding(entry, "suggestion", "Apple 2.3.7", `Duplicate keywords: ${[...duplicates].join(", ")}.`, "Each keyword once; the 100 characters are scarce."));
  }
  if (/,\s+\S/.test(entry.value)) {
    findings.push(finding(entry, "suggestion", "Apple 2.3.7", "Spaces after commas count against the 100-character limit.", "Separate keywords with commas only."));
  }
  return findings;
}

/** Checks that need the whole locale: required fields, subscription terms, the review notes. */
function checkGroup(store, locale, groupEntries) {
  const findings = [];
  const byField = new Map(groupEntries.map((entry) => [entry.field, entry]));
  const sample = groupEntries[0];
  const required = store === "apple" ? APPLE_REQUIRED : PLAY_REQUIRED;
  const isReviewOnlyGroup = store === "apple" && locale === "-";

  if (!isReviewOnlyGroup) {
    for (const field of required) {
      if (!byField.has(field)) {
        const where = store === "apple" ? "App Store Connect" : "Play Console";
        findings.push(finding({ ...sample, field }, "unknown", `${store === "apple" ? "App Store" : "Google Play"} metadata`,
          `No ${field.replace(/_/g, " ")} found for ${locale}.`, `Confirm the value is set in ${where}; a required field left empty blocks the submission.`));
      }
    }
  }

  if (store === "apple" && byField.has("description")) {
    const description = byField.get("description").value;
    if (SUBSCRIPTION_PATTERN.test(description) && !TERMS_PATTERN.test(description)) {
      findings.push(finding(byField.get("description"), "likely", "Apple 3.1.2",
        `The description mentions subscriptions ("${description.match(SUBSCRIPTION_PATTERN)[0]}") but has no Terms of Use (EULA) link.`,
        "Add a working Terms of Use link to the description for every locale, or upload a custom EULA in App Store Connect and link it. The Privacy Policy URL must also be set."));
    }
  }

  if (isReviewOnlyGroup) findings.push(...checkReviewNotes(byField, sample));
  return findings;
}

function checkReviewNotes(byField, sample) {
  const findings = [];
  const notes = byField.get("review_notes")?.value ?? "";
  const demoUser = byField.get("demo_user")?.value ?? "";
  const demoPassword = byField.get("demo_password")?.value ?? "";
  const notesEntry = byField.get("review_notes") ?? { ...sample, field: "review_notes" };

  if (notes.length === 0 && demoUser.length === 0) {
    findings.push(finding(notesEntry, "unknown", "Apple 2.1", "No review notes or demo account found.",
      "App Review asks new submissions for a screen recording, the purpose, access instructions with credentials, the external services, the regional differences and any regulated-industry documents. Write them in App Store Connect or in review_information/notes.txt."));
    return findings;
  }
  const hasCredentials = (demoUser.length > 0 && demoPassword.length > 0) || CREDENTIALS_PATTERN.test(notes);
  if (!hasCredentials) {
    findings.push(finding(notesEntry, "likely", "Apple 2.1", "No demo account or credentials in the review information.",
      "Provide a demo account that lasts two weeks with no two-factor prompt, or state in the notes that the app has no sign-in."));
  }
  if (!(ANY_URL_PATTERN.test(notes) && RECORDING_PATTERN.test(notes))) {
    findings.push(finding(notesEntry, "suggestion", "Apple 2.1", "No link to a screen recording in the review notes.",
      "For a new app or a major version, host a recording made on a physical device and link it; skip for a small update."));
  }
  if (!/\b(purpose|solves|helps|problem|value)\b/i.test(notes)) {
    findings.push(finding(notesEntry, "suggestion", "Apple 2.1", "The notes do not describe the app's purpose.", "Two sentences: the problem it solves and for whom."));
  }
  if (!/\b(external services?|third[- ]party|provider|backend|firebase|auth0|stripe|openai|analytics)\b/i.test(notes)) {
    findings.push(finding(notesEntry, "suggestion", "Apple 2.1", "The notes do not list the external services.", "Name authentication, payments, AI, analytics and storage providers."));
  }
  if (!/\b(region|regional|countr(y|ies)|storefront|all regions|same everywhere)\b/i.test(notes)) {
    findings.push(finding(notesEntry, "suggestion", "Apple 2.1", "The notes say nothing about regional differences.", "Describe them, or confirm the app behaves the same in every region."));
  }
  if (!/\b(feature flags?|flags?|remote config|no feature turns on|nothing hidden)\b/i.test(notes)) {
    findings.push(finding(notesEntry, "suggestion", "Apple 2.5.19", "The notes do not mention feature flags.", "List every flag that gates a user-facing feature with its state during review, or state that none exists."));
  }
  return findings;
}

async function checkUrlReachability(entries) {
  const findings = [];
  const urlEntries = entries.filter((entry) => URL_FIELDS.includes(entry.field) && URL_PATTERN.test(entry.value));
  await Promise.all(urlEntries.map(async (entry) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), URL_TIMEOUT_MILLISECONDS);
    try {
      const response = await fetch(entry.value, { method: "GET", redirect: "follow", signal: controller.signal, headers: { "user-agent": "check-listing" } });
      if (response.status >= 400) {
        findings.push(finding(entry, "likely", entry.store === "apple" ? "Apple 1.5 / 5.1.1" : "Google Play User Data",
          `${entry.value} returned HTTP ${response.status}.`, "Publish the page; the reviewer opens every URL."));
      }
    } catch (error) {
      findings.push(finding(entry, "unknown", "URL reachability", `${entry.value} could not be fetched (${error.name}).`, "Open it in a browser; a network problem on this machine is not a store finding."));
    } finally {
      clearTimeout(timer);
    }
  }));
  return findings;
}

/** Runs every check over the loaded entries and returns the findings sorted by severity. */
export async function checkListing(entries, { checkUrls = false } = {}) {
  const findings = entries.flatMap(checkEntry);
  const groups = new Map();
  for (const entry of entries) {
    const key = `${entry.store}\u0000${entry.locale}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  for (const [key, groupEntries] of groups) {
    const [store, locale] = key.split("\u0000");
    findings.push(...checkGroup(store, locale, groupEntries));
  }
  if (checkUrls) findings.push(...await checkUrlReachability(entries));
  return sortFindings(findings);
}

// ---------------------------------------------------------------------------------------------
// Command line
// ---------------------------------------------------------------------------------------------

async function main() {
  const { positional, options } = parseFlags(process.argv.slice(2), { booleanFlags: ["check-urls", "json", "exit-code"], valuedFlags: ["store"], usage: USAGE });
  if (positional.length !== 1) throw new Error(USAGE);
  const store = options.store ?? "auto";
  if (!["apple", "play", "auto"].includes(store)) throw new Error(`--store must be apple, play or auto, not ${store}`);
  const defaultStore = store === "play" ? "play" : "apple";
  const { entries: allEntries, layouts, warnings } = loadListing(positional[0], defaultStore);
  const entries = store === "auto" ? allEntries : allEntries.filter((entry) => entry.store === store);
  const findings = await checkListing(entries, { checkUrls: options.checkUrls });
  const counts = countBySeverity(findings);
  const nothingChecked = entries.length === 0;

  if (options.json) {
    console.log(JSON.stringify({ path: positional[0], layouts: [...layouts], warnings, fields: entries.length, counts, findings }, null, 2));
  } else {
    const locales = new Set(entries.map((entry) => `${entry.store}/${entry.locale}`));
    printFindings(findings, {
      title: `Listing check: ${positional[0]}`,
      headerLines: [`Layouts: ${[...layouts].join(", ") || "none recognised"}. ${entries.length} field(s) in ${locales.size} store/locale group(s).`, ...warnings.map((warning) => `  warning: ${warning}`)],
      emptyMessage: "No findings. Screenshots, previews, age rating, privacy labels, Data safety and declarations still need a human read.",
    });
    if (nothingChecked) console.error("Nothing recognisable was found under the path, so nothing was checked.");
  }
  process.exit(exitCodeFor(counts, { exitCode: options.exitCode, nothingChecked }));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(2);
  });
}
