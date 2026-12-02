#!/usr/bin/env node
// Scans an iOS, macOS, Android, React Native, Expo or Flutter project for the store rejection causes a static
// read can detect, and reports each with the rule cited, the file and line, and the fix. No dependencies; Node 18+.
//
//   node scan-project.mjs <project-dir> [--store apple|play|auto] [--merged-manifest <AndroidManifest.xml>]
//                                       [--json] [--exit-code] [--list-rules]
//
// Rules (see --list-rules): privacy manifest and Required Reason APIs, purpose strings, App Transport Security,
// export compliance, tracking SDKs without App Tracking Transparency, third-party AI without consent, social login
// without Sign in with Apple, account creation without deletion, purchases without Restore Purchases, external
// payment, private APIs and dynamic code, UIWebView, review-environment detection, secrets, plain http, IPv4
// literals, placeholder copy, other platforms named in user-facing strings, the Android target API level, the Play
// Billing Library version, android:exported, debuggable, cleartext traffic, foreground service permissions,
// restricted permissions and the AD_ID permission.
//
// The source manifest is the pre-merge view; pass --merged-manifest with the build's merged AndroidManifest.xml
// to read what the libraries add. A fact the scan could not resolve (a targetSdk from a convention plugin, no
// manifest at all) is reported as unknown, never as a pass. A match is a lead: the rules skip comments, tests and
// example code, but read the surrounding code before reporting a finding to a human.
// --exit-code exits 1 on any blocking or likely finding, and 2 when no iOS or Android project was recognised.
import { existsSync, readdirSync, statSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { countBySeverity, exitCodeFor, lineOfIndex, parseFlags, printFindings, readText, sortFindings } from "./lib/findings.mjs";

const USAGE = "Usage: node scan-project.mjs <project-dir> [--store apple|play|auto] [--merged-manifest <path>] [--json] [--exit-code] [--list-rules]";
const SKIPPED_DIRECTORIES = new Set(["node_modules", ".git", "Pods", ".symlinks", "build", "dist", ".expo", "DerivedData", "vendor", ".gradle", ".idea", "Carthage", ".build", ".dart_tool", "__tests__", "__mocks__", "e2e", "coverage"]);
const TEST_OR_EXAMPLE_PATH = /(^|[\\/])(tests?|spec|specs|example|examples|fixtures|sample|samples)([\\/]|$)|Tests?\.swift$|UITests|\.(test|spec)\.[cm]?[jt]sx?$|_test\.dart$|AndroidTest|[\\/]test[\\/]/i;
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_LOCATIONS_PER_FINDING = 10;
const MAX_SNIPPET_LENGTH = 80;
const MAX_NAMED_COMPONENTS = 5;
const REQUIRED_TARGET_SDK = 36;
const EXISTING_APP_TARGET_SDK_FLOOR = 35;
const MINIMUM_BILLING_MAJOR = 8;

const LANGUAGE_BY_EXTENSION = {
  ".swift": "swift", ".m": "objc", ".mm": "objc", ".h": "objc", ".kt": "kotlin", ".java": "java",
  ".ts": "typescript", ".tsx": "typescript", ".js": "javascript", ".jsx": "javascript", ".mjs": "javascript", ".cjs": "javascript", ".dart": "dart",
};
const CODE_LANGUAGES = Object.values(LANGUAGE_BY_EXTENSION);
const APPLE_CODE = ["swift", "objc"];
const DEPENDENCY_FILE_NAMES = new Set(["package.json", "pubspec.yaml", "Podfile", "Podfile.lock", "Package.swift", "Package.resolved", "build.gradle", "build.gradle.kts", "settings.gradle", "settings.gradle.kts", "libs.versions.toml", "gradle.properties"]);

const USAGE_DESCRIPTION_PATTERN = /<key>(NS\w*UsageDescription)<\/key>\s*<string>([^<]*)<\/string>/g;
const VAGUE_PURPOSE_PATTERN = /^(camera|location|microphone|photo(s| library)?|contacts?|bluetooth|notifications?)?\s*(access|permission)?\s*(is )?(needed|required|necessary)\.?$|^(this app (needs|requires|uses) .{0,25}|for (the app|functionality)|to function|needed|required)\.?$/i;
const MINIMUM_PURPOSE_LENGTH = 20;

const REQUIRED_REASON_CATEGORIES = [
  { category: "NSPrivacyAccessedAPICategoryFileTimestamp", name: "file timestamps", pattern: /\.creationDate\b|\.modificationDate\b|contentModificationDate|fileModificationDate|NSFileCreationDate|NSFileModificationDate|\b[fl]?stat\s*\(|getattrlist/ },
  { category: "NSPrivacyAccessedAPICategorySystemBootTime", name: "system boot time", pattern: /systemUptime|mach_absolute_time|kern\.boottime|KERN_BOOTTIME/ },
  { category: "NSPrivacyAccessedAPICategoryDiskSpace", name: "disk space", pattern: /volumeAvailableCapacity|volumeTotalCapacity|NSFileSystemFreeSize|NSFileSystemSize|\bstatv?fs\s*\(/ },
  { category: "NSPrivacyAccessedAPICategoryActiveKeyboards", name: "active keyboards", pattern: /activeInputModes/ },
  { category: "NSPrivacyAccessedAPICategoryUserDefaults", name: "user defaults", pattern: /\bUserDefaults\b|NSUserDefaults/ },
];

// Signals are patterns searched over code, resources or dependency manifests. A rule combines them: a feature
// signal without its safeguard signal is a finding about the whole project.
const SIGNALS = {
  trackingSdk: { code: /FirebaseAnalytics|firebase.*analytics|GoogleAnalytics|FBSDK\w*|facebook.*sdk|AdjustSdk|com\.adjust|react-native-adjust|adjust_sdk|AppsFlyer|Amplitude|Mixpanel|@segment\/|analytics-react-native|branch\.io|react-native-branch|BranchSDK|GADMobileAds|admob|AppLovin|IronSource|UnityAds/i, dependencies: /firebase-analytics|firebase_analytics|@react-native-firebase\/analytics|google-mobile-ads|react-native-google-mobile-ads|expo-ads-admob|appsflyer|com\.adjust|react-native-adjust|adjust_sdk|amplitude|mixpanel|@segment\/|segment_analytics|facebook-android-sdk|facebook\.android|react-native-fbsdk|flutter_facebook|applovin|ironsource|unity3d\.ads|branch/i },
  appTrackingTransparency: { code: /ATTrackingManager|requestTrackingAuthorization|AppTrackingTransparency|TrackingTransparency|app_tracking_transparency/i, dependencies: /expo-tracking-transparency|react-native-tracking-transparency|app_tracking_transparency/i },
  socialLogin: { code: /GIDSignIn|GoogleSignIn|FBSDKLoginManager|LoginManager\.logIn|signInWithGoogle|signInWithFacebook|GoogleAuthProvider|FacebookAuthProvider|TwitterAuthProvider|OAuthProvider\(\s*["']google\.com/i, dependencies: /@react-native-google-signin|react-native-fbsdk|google_sign_in|flutter_facebook_auth|GoogleSignIn|FBSDKLoginKit|play-services-auth/i },
  appleLogin: { code: /ASAuthorizationAppleIDProvider|SignInWithApple|signInWithApple|appleAuth|AppleAuthProvider|OAuthProvider\(\s*["']apple\.com/i, dependencies: /expo-apple-authentication|react-native-apple-authentication|sign_in_with_apple/i },
  accountCreation: { code: /createUserWithEmail|createUser\s*\(|signUp\s*\(|signUpWith|createAccount|register(User|Account|WithEmail)|FirebaseAuth|supabase\.auth|Amplify\.Auth|AWSMobileClient|Clerk|CognitoUser/i, dependencies: /firebase-auth|firebase_auth|@react-native-firebase\/auth|auth0|@supabase\/supabase-js|supabase_flutter|aws-amplify|amplify_auth|@clerk\/|androidx\.credentials/i },
  accountDeletion: { code: /deleteAccount|delete_account|deleteUser\b|closeAccount|removeAccount|eraseAccount|accountDeletion|delete.{0,25}account|account.{0,25}delet/i },
  purchases: { code: /SKPaymentQueue|\bStoreKit\b|Product\.purchase|\.purchase\s*\(|launchBillingFlow|BillingClient|RevenueCat|Purchases\.|Qonversion|Adapty|Glassfy|Superwall/i, dependencies: /react-native-iap|react-native-purchases|expo-in-app-purchases|in_app_purchase|purchases_flutter|billingclient:billing|RevenueCat|Qonversion|Adapty/i },
  restorePurchases: { code: /restoreCompletedTransactions|restore.?purchases|restore_purchases|syncPurchases|AppStore\.sync|queryPurchasesAsync|getAvailablePurchases|restoreTransactions/i },
  externalPayment: { code: /stripe.{0,40}(payment|checkout|intent|sheet)|paypal.{0,40}checkout|braintree|checkout\.redirect|razorpay|paddle\.com|lemonsqueezy/i, dependencies: /@stripe\/stripe-react-native|flutter_stripe|stripe-android|stripe-ios|react-native-paypal|braintree/i },
  aiProvider: { code: /api\.openai\.com|generativelanguage\.googleapis\.com|aiplatform\.googleapis\.com|api\.anthropic\.com|api\.mistral\.ai|api\.groq\.com|openrouter\.ai|api\.together\.xyz|api\.replicate\.com|api\.stability\.ai|api\.elevenlabs\.io|api\.deepgram\.com|api\.perplexity\.ai|api\.deepseek\.com|GoogleGenerativeAI|FirebaseAI|FirebaseVertexAI|SwiftOpenAI|SwiftAnthropic/i, dependencies: /["']openai["']|@anthropic-ai\/sdk|@google\/generative-ai|@google\/genai|dart_openai|google_generative_ai|firebase_ai|firebase_vertexai|@react-native-firebase\/ai/i },
  aiConsent: { code: /aiConsent|ai_consent|consentToAI|thirdPartyAI|aiDataSharing|hasAcceptedAI|aiPrivacyNotice|aiDisclosure/i },
  reviewDetection: { code: /sandboxReceipt|isTestFlight|isInReview|\binReview\b|reviewMode|isReviewer|underReview|isAppReview|appReviewMode/ },
  privateApi: { code: /NSSelectorFromString\s*\(\s*"_|performSelector[^\n]*"_|\bdlopen\s*\(|\bdlsym\s*\(/, languages: APPLE_CODE },
  dynamicCode: { code: /\bJSContext\b[^\n]*evaluateScript|\bevaluateScript\s*\(|NSBundle[^\n]*\bload\b/, languages: APPLE_CODE },
  uiWebView: { code: /\bUIWebView\s*[(*]|\bUIWebViewDelegate\b|[:\[]\s*UIWebView\b/, languages: APPLE_CODE, codeOnly: true },
  secret: { code: /sk_(live|test)_[A-Za-z0-9]{10,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{36}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----|(api[_-]?key|api[_-]?secret|secret[_-]?key|client[_-]?secret)\s*[:=]\s*["'][A-Za-z0-9_\-]{24,}["']/i, perLine: true },
  httpUrl: { code: /["'](http:\/\/[^"'\s]+)["']/, ignore: /localhost|127\.0\.0\.1|0\.0\.0\.0|10\.\d|192\.168\.|example\.|w3\.org|xmlns|schemas\.|apple\.com\/DTDs|ns\.adobe/i, perLine: true },
  ipv4Literal: { code: /\b(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}\b/, ignore: /version|0\.0\.0\.0|127\.0\.0\.1|255\.255\.255|\b\d+\.\d+\.\d+\.\d+\.\d|semver|build/i, perLine: true },
  placeholderCopy: { code: /["'`][^"'`\n]*\b(lorem ipsum|coming soon|under construction|tbd)\b[^"'`\n]*["'`]|\b(lorem ipsum)\b/i, ignore: /placeholder\s*[:=(]|func\s+placeholder|\.placeholder\b/i, perLine: true, resources: true },
  platformMention: { code: /["'`][^"'`\n]*\b(Android|Google Play|Play Store|Galaxy Store)\b[^"'`\n]*["'`]/, ignore: /Platform\.|import |require\(|from\s+["']|@react-native|androidx|\.android\b|\/android\/|BuildConfig|process\.env|\.gradle|expo-|plugins/, perLine: true, resources: true },
};

// Play permissions that create an obligation. componentBound permissions appear as android:permission on a
// service or receiver rather than in <uses-permission>.
const RESTRICTED_PERMISSIONS = [
  { names: ["READ_SMS", "SEND_SMS", "RECEIVE_SMS", "RECEIVE_MMS", "RECEIVE_WAP_PUSH", "WRITE_SMS"], severity: "likely", rule: "Google Play SMS and Call Log permissions", message: "SMS permissions need a Play-approved core use case and the Permissions Declaration Form; one-time passwords do not qualify.", fix: "Use the SMS Retriever API or the SMS User Consent API, or file the declaration with the approved use case." },
  { names: ["READ_CALL_LOG", "WRITE_CALL_LOG", "PROCESS_OUTGOING_CALLS"], severity: "likely", rule: "Google Play SMS and Call Log permissions", message: "Call log permissions need a Play-approved core use case and the declaration form; phone-call account verification stopped being a permitted use in the July 2026 policy round.", fix: "Remove the permission or move verification to the Digital Credentials API or the SMS Retriever API." },
  { names: ["MANAGE_EXTERNAL_STORAGE"], severity: "likely", rule: "Google Play All files access", message: "All files access is granted only to file managers, backup tools and similar core purposes, with a declaration.", fix: "Use the Storage Access Framework, MediaStore or scoped storage; file the declaration only when broad access is the core feature." },
  { names: ["QUERY_ALL_PACKAGES"], severity: "likely", rule: "Google Play Package visibility", message: "Broad package visibility is limited to launchers, antivirus and accessibility tools, with a declaration.", fix: "Replace it with a <queries> element that names the packages or intents the app needs." },
  { names: ["REQUEST_INSTALL_PACKAGES"], severity: "likely", rule: "Google Play Device and Network Abuse", message: "Installing packages is limited to app stores, enterprise management and file managers with a declaration, and reads as off-Play code distribution otherwise.", fix: "Remove the permission unless app distribution is the core purpose." },
  { names: ["ACCESS_BACKGROUND_LOCATION"], severity: "likely", rule: "Google Play Location", message: "Background location needs a clear user benefit, prominent disclosure, in-app consent and a video of the feature; it is reviewed individually.", fix: "Use foreground location or the Geofence API; keep the permission only when the feature needs it, and prepare the declaration and the video." },
  { names: ["READ_MEDIA_IMAGES", "READ_MEDIA_VIDEO"], severity: "suggestion", rule: "Google Play Photo and Video Permissions", minimumTargetSdk: 33, message: "Broad photo and video access is allowed only when the system photo picker cannot serve the core feature, with a declaration; an avatar picker does not qualify.", fix: "Switch to the Android Photo Picker, or complete the declaration when a full-library view is the core feature." },
  { names: ["BIND_ACCESSIBILITY_SERVICE"], severity: "likely", rule: "Google Play Accessibility", componentBound: true, message: "Accessibility services may only help users with disabilities and must be disclosed in the listing and in the app; automation, overlays or ad interaction through them lead to suspension.", fix: "Confirm the service exists for users with disabilities and set IsAccessibilityTool, or use a purpose-built API." },
  { names: ["BIND_VPN_SERVICE"], severity: "suggestion", rule: "Google Play VPN Service", componentBound: true, message: "VpnService is allowed only when a VPN is the core purpose, with the VPN declaration in Play Console.", fix: "Complete the VPN declaration, or remove the service." },
  { names: ["BIND_DEVICE_ADMIN"], severity: "suggestion", rule: "Google Play Device admin", componentBound: true, message: "Device admin is limited to genuine device or family management.", fix: "Confirm the use case and that admin rights can be revoked normally." },
  { names: ["SYSTEM_ALERT_WINDOW"], severity: "suggestion", rule: "Google Play Overlays", message: "Overlays are scrutinised because they can hide consent prompts and system UI.", fix: "Use in-app UI, notifications or picture-in-picture; never draw over a permission or consent prompt." },
  { names: ["PACKAGE_USAGE_STATS"], severity: "suggestion", rule: "Google Play User Data", message: "App usage data is personal and sensitive: it needs a prominent disclosure and consent before collection, plus the Data safety declaration.", fix: "Add the disclosure before requesting usage access and declare the collection." },
  { names: ["READ_CONTACTS", "WRITE_CONTACTS"], severity: "suggestion", rule: "Google Play User Data and the Contacts Permissions policy", message: "Contacts need a prominent disclosure and a Data safety declaration today; the Contacts Permissions policy announced for 2027 limits broad access to cases the system contact picker cannot serve.", fix: "Plan a move to the contact picker and confirm contacts are declared in the Data safety form." },
];

const FOREGROUND_SERVICE_PERMISSIONS = {
  camera: "FOREGROUND_SERVICE_CAMERA", connectedDevice: "FOREGROUND_SERVICE_CONNECTED_DEVICE", dataSync: "FOREGROUND_SERVICE_DATA_SYNC",
  health: "FOREGROUND_SERVICE_HEALTH", location: "FOREGROUND_SERVICE_LOCATION", mediaPlayback: "FOREGROUND_SERVICE_MEDIA_PLAYBACK",
  mediaProjection: "FOREGROUND_SERVICE_MEDIA_PROJECTION", microphone: "FOREGROUND_SERVICE_MICROPHONE", phoneCall: "FOREGROUND_SERVICE_PHONE_CALL",
  remoteMessaging: "FOREGROUND_SERVICE_REMOTE_MESSAGING", specialUse: "FOREGROUND_SERVICE_SPECIAL_USE", systemExempted: "FOREGROUND_SERVICE_SYSTEM_EXEMPTED",
  mediaProcessing: "FOREGROUND_SERVICE_MEDIA_PROCESSING", fileManagement: "FOREGROUND_SERVICE_FILE_MANAGEMENT",
};
const ADS_SDK_PATTERN = /play-services-ads|applovin|ironsource|unity3d\.ads|appsflyer|com\.adjust|facebook-android-sdk|facebook\.android|inmobi|vungle|chartboost|react-native-google-mobile-ads|expo-ads-admob|google_mobile_ads/i;

// ---------------------------------------------------------------------------------------------
// Loading the project
// ---------------------------------------------------------------------------------------------

function isCommentLine(line) {
  const trimmed = line.trim();
  return trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*") || trimmed.startsWith("<!--");
}

/** Blanks string literals and strips comments from one line, for rules that must match code only. */
function stripStringsAndComments(line) {
  let output = "";
  let quote = null;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quote) {
      output += " ";
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'" || character === "`") { quote = character; output += " "; continue; }
    if (character === "/" && line[index + 1] === "/") break;
    if (character === "/" && line[index + 1] === "*") {
      const end = line.indexOf("*/", index + 2);
      if (end === -1) break;
      index = end + 1;
      output += " ";
      continue;
    }
    output += character;
  }
  return output;
}

function walk(root, visit) {
  const stack = [root];
  while (stack.length > 0) {
    const directory = stack.pop();
    let entries;
    try { entries = readdirSync(directory, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (SKIPPED_DIRECTORIES.has(entry.name) || entry.name.endsWith(".xcarchive") || entry.name.endsWith(".xcassets")) continue;
        stack.push(path);
      } else if (entry.isFile()) visit(path, entry.name);
    }
  }
}

/** Reads the project into the model every rule reads: code files, resources, configs, manifests and dependencies. */
export function loadProject(root, { mergedManifestPath } = {}) {
  const project = {
    root, codeFiles: [], resourceFiles: [], infoPlists: [], privacyManifests: [], expoConfig: null, expoConfigFile: null, hasDynamicExpoConfig: false,
    androidManifests: [], mergedManifest: null, gradleFiles: [], dependencyFiles: [], hasXcodeProject: false, hasAndroidProject: false,
  };
  walk(root, (path, name) => {
    const relativePath = relative(root, path).split(sep).join("/");
    const lowerName = name.toLowerCase();
    if (TEST_OR_EXAMPLE_PATH.test(relativePath) && lowerName !== "androidmanifest.xml") return;
    let size = 0;
    try { size = statSync(path).size; } catch { return; }
    if (size > MAX_FILE_BYTES) return;
    const extension = extname(name).toLowerCase();
    const read = () => { try { return readText(path); } catch { return ""; } };

    if (lowerName === "info.plist") project.infoPlists.push({ path, relativePath, text: read() });
    else if (lowerName === "privacyinfo.xcprivacy") project.privacyManifests.push({ path, relativePath, text: read() });
    else if (lowerName === "androidmanifest.xml") {
      if (!/[\\/]build[\\/]/.test(relativePath) && !/AndroidTest|[\\/]test[\\/]/i.test(relativePath)) project.androidManifests.push({ path, relativePath, text: read() });
      project.hasAndroidProject = true;
    } else if (lowerName === "app.json" || lowerName === "app.config.js" || lowerName === "app.config.ts") {
      if (lowerName === "app.json") {
        try {
          const parsed = JSON.parse(read());
          if (parsed && parsed.expo) { project.expoConfig = parsed.expo; project.expoConfigFile = relativePath; }
        } catch { /* not an Expo config */ }
      } else project.hasDynamicExpoConfig = true;
    } else if (DEPENDENCY_FILE_NAMES.has(name)) {
      const file = { path, relativePath, text: read() };
      project.dependencyFiles.push(file);
      if (/\.gradle(\.kts)?$|libs\.versions\.toml$|gradle\.properties$/.test(name)) { project.gradleFiles.push(file); project.hasAndroidProject = true; }
    } else if (name === "project.pbxproj" || extension === ".xcscheme") project.hasXcodeProject = true;
    else if (extension in LANGUAGE_BY_EXTENSION) {
      const text = read();
      project.codeFiles.push({ path, relativePath, language: LANGUAGE_BY_EXTENSION[extension], lines: text.split("\n") });
    } else if (extension === ".strings" || (lowerName === "strings.xml" && /[\\/]res[\\/]values/.test(relativePath))) {
      project.resourceFiles.push({ path, relativePath, language: "resource", lines: read().split("\n") });
    }
  });
  if (mergedManifestPath) project.mergedManifest = { path: mergedManifestPath, relativePath: relative(root, mergedManifestPath).split(sep).join("/") || mergedManifestPath, text: readText(mergedManifestPath) };
  project.hasAppleProject = project.hasXcodeProject || project.infoPlists.length > 0 || project.codeFiles.some((file) => APPLE_CODE.includes(file.language)) || Boolean(project.expoConfig && project.expoConfig.ios) || existsSync(join(root, "ios"));
  project.hasAndroidProject = project.hasAndroidProject || Boolean(project.expoConfig && project.expoConfig.android) || existsSync(join(root, "android"));
  return project;
}

// ---------------------------------------------------------------------------------------------
// Searching
// ---------------------------------------------------------------------------------------------

/** First location of `pattern` in the code (and resources when asked), skipping comments. */
function findInCode(project, pattern, { languages, codeOnly = false, ignore, resources = false, all = false } = {}) {
  const files = resources ? [...project.codeFiles, ...project.resourceFiles] : project.codeFiles;
  const hits = [];
  for (const file of files) {
    if (languages && file.language !== "resource" && !languages.includes(file.language)) continue;
    for (let index = 0; index < file.lines.length; index += 1) {
      const line = file.lines[index];
      if (isCommentLine(line) || (ignore && ignore.test(line))) continue;
      const subject = codeOnly ? stripStringsAndComments(line) : line;
      if (pattern.test(subject)) {
        hits.push({ where: `${file.relativePath}:${index + 1}`, text: line.trim() });
        if (!all) return hits;
      }
    }
  }
  return hits;
}

function findInDependencies(project, pattern) {
  for (const file of project.dependencyFiles) {
    const match = pattern.exec(file.text);
    if (match) return { where: `${file.relativePath}:${lineOfIndex(file.text, match.index)}`, text: match[0] };
  }
  return null;
}

/** First location of a signal in code or dependency manifests, or null. */
function findSignal(project, signalName) {
  const signal = SIGNALS[signalName];
  const codeHit = findInCode(project, signal.code, { languages: signal.languages, codeOnly: signal.codeOnly, ignore: signal.ignore, resources: signal.resources })[0];
  if (codeHit) return codeHit;
  return signal.dependencies ? findInDependencies(project, signal.dependencies) : null;
}

function finding(id, store, rule, severity, where, message, fix) {
  return { id, severity, store, rule, where, message, fix };
}

function describeLocations(hits) {
  const shown = hits.slice(0, MAX_LOCATIONS_PER_FINDING).map((hit) => hit.where);
  return hits.length > MAX_LOCATIONS_PER_FINDING ? `${shown.join(", ")} and ${hits.length - MAX_LOCATIONS_PER_FINDING} more` : shown.join(", ");
}

// ---------------------------------------------------------------------------------------------
// Apple rules
// ---------------------------------------------------------------------------------------------

function usageDescriptions(project) {
  const entries = [];
  for (const plist of project.infoPlists) {
    for (const match of plist.text.matchAll(USAGE_DESCRIPTION_PATTERN)) entries.push({ key: match[1], value: match[2].trim(), where: `${plist.relativePath}:${lineOfIndex(plist.text, match.index)}` });
  }
  const expoInfoPlist = project.expoConfig?.ios?.infoPlist;
  if (expoInfoPlist) {
    for (const [key, value] of Object.entries(expoInfoPlist)) {
      if (/^NS\w*UsageDescription$/.test(key) && typeof value === "string") entries.push({ key, value: value.trim(), where: `${project.expoConfigFile} expo.ios.infoPlist.${key}` });
    }
  }
  return entries;
}

function applePlatformDetected(project) {
  return project.hasAppleProject;
}

const APPLE_RULES = [
  {
    id: "apple-privacy-manifest-missing", store: "apple", rule: "Apple privacy manifests (ITMS-91053)", severity: "blocking",
    check(project) {
      if (project.privacyManifests.length > 0 || project.codeFiles.every((file) => !APPLE_CODE.includes(file.language))) return [];
      const used = REQUIRED_REASON_CATEGORIES.filter((category) => findInCode(project, category.pattern, { languages: APPLE_CODE }).length > 0).map((category) => category.name);
      return [finding(this.id, this.store, this.rule, this.severity, "project",
        `No PrivacyInfo.xcprivacy in the app's own code${used.length > 0 ? `, and the code uses Required Reason APIs for ${used.join(", ")}` : ""}.`,
        "Add a PrivacyInfo.xcprivacy to the app target declaring NSPrivacyTracking, the tracking domains, the collected data types and every Required Reason API category the app's own code uses.")];
    },
  },
  {
    id: "apple-required-reason-api-undeclared", store: "apple", rule: "Apple privacy manifests (ITMS-91053)", severity: "blocking",
    check(project) {
      if (project.privacyManifests.length === 0) return [];
      const declared = new Set(project.privacyManifests.flatMap((manifest) => manifest.text.match(/NSPrivacyAccessedAPICategory\w+/g) ?? []));
      const findings = [];
      for (const category of REQUIRED_REASON_CATEGORIES) {
        if (declared.has(category.category)) continue;
        const hit = findInCode(project, category.pattern, { languages: APPLE_CODE })[0];
        if (hit) findings.push(finding(this.id, this.store, this.rule, this.severity, hit.where, `The code uses a Required Reason API for ${category.name} (${hit.text.slice(0, MAX_SNIPPET_LENGTH)}) and the privacy manifest does not declare ${category.category}.`, `Add ${category.category} with an approved reason code to NSPrivacyAccessedAPITypes.`));
      }
      return findings;
    },
  },
  {
    id: "apple-purpose-string-empty", store: "apple", rule: "Apple 5.1.1(i)", severity: "blocking",
    check(project) {
      return usageDescriptions(project).filter((entry) => entry.value.length === 0)
        .map((entry) => finding(this.id, this.store, this.rule, this.severity, entry.where, `${entry.key} is declared with an empty purpose string.`, "Write a purpose string that names the feature and why it needs the permission."));
    },
  },
  {
    id: "apple-purpose-string-vague", store: "apple", rule: "Apple 5.1.1(i)", severity: "likely",
    check(project) {
      return usageDescriptions(project).filter((entry) => entry.value.length > 0 && (entry.value.length < MINIMUM_PURPOSE_LENGTH || VAGUE_PURPOSE_PATTERN.test(entry.value)))
        .map((entry) => finding(this.id, this.store, this.rule, this.severity, entry.where, `${entry.key} is "${entry.value}", which names the permission but not the feature.`, 'Say which feature uses it and why, for example "Scan the barcode on a product to add it to your shopping list".'));
    },
  },
  {
    id: "apple-ats-disabled", store: "apple", rule: "Apple 1.6", severity: "likely",
    check(project) {
      return project.infoPlists.filter((plist) => /<key>NSAllowsArbitraryLoads<\/key>\s*<true\s*\/>/.test(plist.text))
        .map((plist) => finding(this.id, this.store, this.rule, this.severity, `${plist.relativePath}:${lineOfIndex(plist.text, plist.text.indexOf("NSAllowsArbitraryLoads"))}`, "App Transport Security is disabled for every host (NSAllowsArbitraryLoads = true).", "Remove the global exception and allow only the named legacy hosts, or use HTTPS everywhere."));
    },
  },
  {
    id: "apple-export-compliance-missing", store: "apple", rule: "App Store Connect export compliance", severity: "suggestion",
    check(project) {
      if (!applePlatformDetected(project)) return [];
      const declaredInPlist = project.infoPlists.some((plist) => plist.text.includes("ITSAppUsesNonExemptEncryption"));
      const declaredInExpo = Boolean(project.expoConfig?.ios?.config && "usesNonExemptEncryption" in project.expoConfig.ios.config) || (project.expoConfig?.ios?.infoPlist && "ITSAppUsesNonExemptEncryption" in project.expoConfig.ios.infoPlist);
      if (declaredInPlist || declaredInExpo || (project.infoPlists.length === 0 && !project.expoConfig)) return [];
      return [finding(this.id, this.store, this.rule, this.severity, project.infoPlists[0]?.relativePath ?? project.expoConfigFile, "No encryption export-compliance declaration; App Store Connect asks about it on every upload.", "Set ITSAppUsesNonExemptEncryption (Expo: expo.ios.config.usesNonExemptEncryption) to false when the app only uses exempt encryption such as HTTPS, otherwise true with the documentation.")];
    },
  },
  {
    id: "apple-tracking-without-att", store: "apple", rule: "Apple 5.1.2(i)", severity: "likely",
    check(project) {
      const tracking = findSignal(project, "trackingSdk");
      if (!tracking || findSignal(project, "appTrackingTransparency")) return [];
      const hasUsageDescription = usageDescriptions(project).some((entry) => entry.key === "NSUserTrackingUsageDescription");
      return [finding(this.id, this.store, this.rule, this.severity, tracking.where, `An analytics, attribution or ads SDK is present (${tracking.text.slice(0, MAX_SNIPPET_LENGTH)}) and nothing requests App Tracking Transparency${hasUsageDescription ? "" : "; NSUserTrackingUsageDescription is also missing"}.`, "Request tracking authorisation before the SDK starts tracking, add NSUserTrackingUsageDescription, and set NSPrivacyTracking and the tracking domains in the privacy manifest. If the SDK does not track, document that in the App Privacy answers.")];
    },
  },
  {
    id: "apple-ai-provider-without-consent", store: "apple", rule: "Apple 5.1.2(i)", severity: "likely",
    check(project) {
      const provider = findSignal(project, "aiProvider");
      if (!provider || findSignal(project, "aiConsent")) return [];
      return [finding(this.id, this.store, this.rule, this.severity, provider.where, `Personal data appears to reach a third-party AI provider (${provider.text.slice(0, MAX_SNIPPET_LENGTH)}) and no consent gate was found.`, "Show a consent screen that names the provider and the data sent before the first request, store the choice, offer a way to withdraw it, and name the provider in the privacy policy and the App Privacy answers.")];
    },
  },
  {
    id: "apple-social-login-without-apple", store: "apple", rule: "Apple 4.8", severity: "likely",
    check(project) {
      const social = findSignal(project, "socialLogin");
      if (!social || findSignal(project, "appleLogin")) return [];
      return [finding(this.id, this.store, this.rule, this.severity, social.where, `A third-party login is offered (${social.text.slice(0, MAX_SNIPPET_LENGTH)}) and no Sign in with Apple or equivalent privacy-focused login was found.`, "Add Sign in with Apple at equal prominence, or another login that limits data to name and email, lets users hide their email and does not track.")];
    },
  },
  {
    id: "apple-uiwebview", store: "apple", rule: "Apple 2.5.1", severity: "blocking",
    check(project) {
      const hit = findSignal(project, "uiWebView");
      return hit ? [finding(this.id, this.store, this.rule, this.severity, hit.where, "UIWebView is still linked; Apple stopped accepting apps and updates that use it.", "Migrate to WKWebView and update any dependency that still references UIWebView.")] : [];
    },
  },
  {
    id: "apple-private-api-or-dynamic-code", store: "apple", rule: "Apple 2.5.1 and 2.5.2", severity: "blocking",
    check(project) {
      const findings = [];
      const privateApi = findSignal(project, "privateApi");
      if (privateApi) findings.push(finding(this.id, this.store, this.rule, this.severity, privateApi.where, `Private or undocumented API access (${privateApi.text.slice(0, MAX_SNIPPET_LENGTH)}).`, "Replace it with the public API."));
      const dynamicCode = findSignal(project, "dynamicCode");
      if (dynamicCode) findings.push(finding(this.id, this.store, this.rule, this.severity, dynamicCode.where, `Code is loaded or evaluated at runtime (${dynamicCode.text.slice(0, MAX_SNIPPET_LENGTH)}).`, "Keep every feature in the submitted binary; a JavaScript runtime is allowed only when it does not change the app's purpose or features."));
      return findings;
    },
  },
  {
    id: "apple-review-environment-detection", store: "apple", rule: "Apple 2.5.19", severity: "blocking",
    check(project) {
      const hit = findSignal(project, "reviewDetection");
      return hit ? [finding(this.id, this.store, this.rule, this.severity, hit.where, `The code checks whether it is running under review or TestFlight (${hit.text.slice(0, MAX_SNIPPET_LENGTH)}).`, "Remove behaviour that differs during review. A sandbox check may only choose the receipt-validation endpoint; every feature must be reachable by the reviewer and described in the notes.")] : [];
    },
  },
  {
    id: "apple-platform-mention", store: "apple", rule: "Apple 2.3.10", severity: "suggestion",
    check(project) {
      const hits = findInCode(project, SIGNALS.platformMention.code, { ignore: SIGNALS.platformMention.ignore, resources: true, all: true });
      return hits.length > 0 ? [finding(this.id, this.store, this.rule, this.severity, hits[0].where, `User-facing text names another platform or marketplace in ${hits.length} place(s): ${describeLocations(hits)}.`, 'Remove the reference from text shown on iOS or make it generic ("your previous device"); a platform check in code is fine.')] : [];
    },
  },
];

// ---------------------------------------------------------------------------------------------
// Rules for both stores
// ---------------------------------------------------------------------------------------------

const SHARED_RULES = [
  {
    id: "both-account-without-deletion", store: "both", rule: "Apple 5.1.1(v) and Google Play Account deletion", severity: "likely",
    check(project) {
      const creation = findSignal(project, "accountCreation");
      if (!creation || findSignal(project, "accountDeletion")) return [];
      return [finding(this.id, this.store, this.rule, this.severity, creation.where, `The app creates accounts (${creation.text.slice(0, MAX_SNIPPET_LENGTH)}) and no account deletion was found anywhere in the project.`, "Add an in-app deletion flow that removes the account and its data (not a deactivation), and for Google Play also a web deletion URL entered in the Data safety form.")];
    },
  },
  {
    id: "both-purchases-without-restore", store: "both", rule: "Apple 3.1.1 and Google Play Billing", severity: "likely",
    check(project) {
      const purchases = findSignal(project, "purchases");
      if (!purchases || findSignal(project, "restorePurchases")) return [];
      return [finding(this.id, this.store, this.rule, this.severity, purchases.where, `In-app purchases are implemented (${purchases.text.slice(0, MAX_SNIPPET_LENGTH)}) and no Restore Purchases path was found.`, "Add a Restore Purchases control that restores completed transactions or syncs entitlements, and show it in the review recording.")];
    },
  },
  {
    id: "both-external-payment", store: "both", rule: "Apple 3.1.1 and Google Play Payments", severity: "likely",
    check(project) {
      const payment = findSignal(project, "externalPayment");
      return payment ? [finding(this.id, this.store, this.rule, this.severity, payment.where, `An external payment processor is integrated (${payment.text.slice(0, MAX_SNIPPET_LENGTH)}).`, "Confirm it is used only for physical goods and services, or for links the storefront allows. Digital goods, subscriptions and credits go through StoreKit and Play Billing.")] : [];
    },
  },
  {
    id: "both-hardcoded-secret", store: "both", rule: "Apple 1.6 and Google Play Malicious Behavior", severity: "blocking",
    check(project) {
      const hits = findInCode(project, SIGNALS.secret.code, { all: true });
      return hits.length > 0 ? [finding(this.id, this.store, this.rule, this.severity, hits[0].where, `${hits.length} credential-shaped literal(s) in the code: ${describeLocations(hits)}.`, "Move secrets to the server or the platform keychain and rotate the exposed ones; a public client key is fine only when the provider designs it to be public.")] : [];
    },
  },
  {
    id: "both-placeholder-copy", store: "both", rule: "Apple 2.1 and Google Play Metadata policy", severity: "likely",
    check(project) {
      const hits = findInCode(project, SIGNALS.placeholderCopy.code, { ignore: SIGNALS.placeholderCopy.ignore, resources: true, all: true });
      return hits.length > 0 ? [finding(this.id, this.store, this.rule, this.severity, hits[0].where, `Placeholder copy in ${hits.length} place(s): ${describeLocations(hits)}.`, "Replace it with final content before building the release.")] : [];
    },
  },
  {
    id: "both-plain-http-url", store: "both", rule: "Apple 1.6 and Google Play User Data", severity: "suggestion",
    check(project) {
      const hits = findInCode(project, SIGNALS.httpUrl.code, { ignore: SIGNALS.httpUrl.ignore, all: true });
      return hits.length > 0 ? [finding(this.id, this.store, this.rule, this.severity, hits[0].where, `${hits.length} plain http URL(s): ${describeLocations(hits)}.`, "Use https. App Transport Security blocks plain http by default, and Play requires personal data to travel encrypted.")] : [];
    },
  },
  {
    id: "both-ipv4-literal", store: "both", rule: "Apple 2.5.5", severity: "suggestion",
    check(project) {
      const hits = findInCode(project, SIGNALS.ipv4Literal.code, { ignore: SIGNALS.ipv4Literal.ignore, all: true });
      return hits.length > 0 ? [finding(this.id, this.store, this.rule, this.severity, hits[0].where, `${hits.length} IPv4 literal(s): ${describeLocations(hits)}.`, "Use hostnames; the app must work on an IPv6-only network.")] : [];
    },
  },
];

// ---------------------------------------------------------------------------------------------
// Google Play rules
// ---------------------------------------------------------------------------------------------

function parseAndroidManifest(file) {
  const text = file.text;
  const attribute = (attributes, name) => new RegExp(`android:${name}="([^"]*)"`).exec(attributes)?.[1];
  const permissions = [...text.matchAll(/<uses-permission(?:-sdk-23)?\b[^>]*android:name="([^"]+)"/g)].map((match) => ({ name: match[1].replace(/^android\.permission\./, ""), line: lineOfIndex(text, match.index) }));
  const application = /<application\b([^>]*)>/.exec(text);
  const components = [];
  for (const match of text.matchAll(/<(activity|activity-alias|service|receiver|provider)\b([^>]*?)(\/>|>([\s\S]*?)<\/\1>)/g)) {
    components.push({
      kind: match[1], name: attribute(match[2], "name") ?? "(unnamed)", exported: attribute(match[2], "exported"),
      foregroundServiceType: attribute(match[2], "foregroundServiceType"), permission: attribute(match[2], "permission")?.replace(/^android\.permission\./, ""),
      hasIntentFilter: /<intent-filter\b/.test(match[4] ?? ""), line: lineOfIndex(text, match.index),
    });
  }
  return {
    file, permissions, components,
    debuggable: application ? attribute(application[1], "debuggable") : undefined,
    usesCleartextTraffic: application ? attribute(application[1], "usesCleartextTraffic") : undefined,
    applicationLine: application ? lineOfIndex(text, application.index) : 1,
  };
}

/** The manifests to judge: the merged one when given, else the source ones with an <application> element. */
function manifestsToJudge(project) {
  if (project.mergedManifest) return [parseAndroidManifest(project.mergedManifest)];
  const parsed = project.androidManifests.map(parseAndroidManifest);
  const withApplication = parsed.filter((manifest) => /<application\b/.test(manifest.file.text));
  return withApplication.length > 0 ? withApplication : parsed;
}

function expoAndroidPermissions(project) {
  const list = project.expoConfig?.android?.permissions;
  return Array.isArray(list) ? list.map((name) => String(name).replace(/^android\.permission\./, "")) : [];
}

/** Resolves an integer that may be written inline or through a Gradle variable, a version catalog or gradle.properties. */
function resolveGradleInteger(project, rawValue) {
  const cleaned = rawValue.replace(/["']/g, "").trim();
  if (/^\d+$/.test(cleaned)) return Number(cleaned);
  const variable = /([A-Za-z_][\w.]*)\s*$/.exec(cleaned.replace(/\.get\(\)|\.toInt\(\)|rootProject\.ext\.|project\.ext\.|ext\.|libs\.versions\./g, ""))?.[1];
  if (!variable) return null;
  const shortName = variable.split(".").pop();
  for (const file of project.gradleFiles) {
    const direct = new RegExp(`(?:^|[\\s{])${shortName}\\s*[=:]\\s*"?(\\d+)"?`, "m").exec(file.text);
    if (direct) return Number(direct[1]);
    const kebab = new RegExp(`^${shortName.replace(/[A-Z]/g, (letter) => `[-.]?${letter.toLowerCase()}`)}\\s*=\\s*"(\\d+)"`, "im").exec(file.text);
    if (kebab) return Number(kebab[1]);
  }
  return null;
}

function resolveTargetSdk(project) {
  for (const file of project.gradleFiles) {
    const match = /targetSdk(?:Version)?\s*(?:=|\(|\s)\s*([^\n)]+)/.exec(file.text);
    if (!match) continue;
    const value = resolveGradleInteger(project, match[1].trim());
    if (value) return { value, where: `${file.relativePath}:${lineOfIndex(file.text, match.index)}` };
    if (/flutter\.targetSdkVersion/.test(match[1])) return { value: null, where: `${file.relativePath}:${lineOfIndex(file.text, match.index)}`, reason: "it follows the installed Flutter SDK (flutter.targetSdkVersion)" };
    return { value: null, where: `${file.relativePath}:${lineOfIndex(file.text, match.index)}`, reason: `"${match[1].trim()}" could not be resolved from the Gradle files, the version catalog or gradle.properties` };
  }
  const buildProperties = (project.expoConfig?.plugins ?? []).find((plugin) => Array.isArray(plugin) && plugin[0] === "expo-build-properties");
  const expoTarget = buildProperties?.[1]?.android?.targetSdkVersion;
  if (typeof expoTarget === "number") return { value: expoTarget, where: `${project.expoConfigFile} expo-build-properties.android.targetSdkVersion` };
  if (project.expoConfig) return { value: null, where: project.expoConfigFile, reason: "Expo sets it from the SDK version unless expo-build-properties overrides it" };
  return null;
}

function resolveBillingMajor(project) {
  for (const file of project.gradleFiles) {
    const inline = /billingclient:billing(?:-ktx)?:(\d+)/.exec(file.text);
    if (inline) return { value: Number(inline[1]), where: `${file.relativePath}:${lineOfIndex(file.text, inline.index)}` };
    const catalog = /billingclient:billing(?:-ktx)?["']?\s*,?\s*version(?:\.ref)?\s*=\s*"([^"]+)"/.exec(file.text) ?? /com\.android\.billingclient[^\n]*version\.ref\s*=\s*"([^"]+)"/.exec(file.text);
    if (catalog) {
      const resolved = /^\d/.test(catalog[1]) ? Number(catalog[1].split(".")[0]) : resolveGradleInteger(project, catalog[1]) ?? (() => {
        const versionLine = new RegExp(`^${catalog[1]}\\s*=\\s*"(\\d+)`, "m").exec(file.text);
        return versionLine ? Number(versionLine[1]) : null;
      })();
      return { value: resolved, where: `${file.relativePath}:${lineOfIndex(file.text, catalog.index)}` };
    }
  }
  return null;
}

const PLAY_RULES = [
  {
    id: "play-target-sdk", store: "play", rule: "Google Play Target API level", severity: "blocking",
    check(project) {
      const target = resolveTargetSdk(project);
      if (!target) return [];
      if (target.value === null) return [finding(this.id, this.store, this.rule, "unknown", target.where, `targetSdk could not be resolved: ${target.reason}.`, `Confirm the release targets API ${REQUIRED_TARGET_SDK} or higher, which new apps and updates have needed since 2026-08-31.`)];
      if (target.value < EXISTING_APP_TARGET_SDK_FLOOR) return [finding(this.id, this.store, this.rule, "blocking", target.where, `targetSdk ${target.value} is below API ${EXISTING_APP_TARGET_SDK_FLOOR}, the floor for apps already on Google Play, and below API ${REQUIRED_TARGET_SDK}, required for new apps and updates since 2026-08-31.`, `Set targetSdk = ${REQUIRED_TARGET_SDK} and re-test the behaviour changes of Android 16.`)];
      if (target.value < REQUIRED_TARGET_SDK) return [finding(this.id, this.store, this.rule, "likely", target.where, `targetSdk ${target.value} is below API ${REQUIRED_TARGET_SDK}, required for new apps and updates since 2026-08-31 (Wear OS, TV, Automotive and XR follow their own schedule).`, `Set targetSdk = ${REQUIRED_TARGET_SDK} and re-test the behaviour changes of Android 16.`)];
      return [];
    },
  },
  {
    id: "play-billing-library-version", store: "play", rule: "Google Play Billing Library deprecation", severity: "likely",
    check(project) {
      const billing = resolveBillingMajor(project);
      if (!billing) return [];
      if (billing.value === null) return [finding(this.id, this.store, this.rule, "unknown", billing.where, "The Play Billing Library version could not be resolved.", `Confirm the app uses version ${MINIMUM_BILLING_MAJOR} or higher, required for new apps and updates since 2026-08-31.`)];
      if (billing.value < MINIMUM_BILLING_MAJOR) return [finding(this.id, this.store, this.rule, this.severity, billing.where, `Play Billing Library ${billing.value} is past its support window; updates using it cannot be published since 2026-08-31.`, `Upgrade com.android.billingclient:billing to ${MINIMUM_BILLING_MAJOR}.x or higher; there is no direct migration from 7 to 9.`)];
      return [];
    },
  },
  {
    id: "play-debuggable", store: "play", rule: "Google Play Malicious Behavior", severity: "blocking",
    check(project) {
      return manifestsToJudge(project).filter((manifest) => manifest.debuggable === "true")
        .map((manifest) => finding(this.id, this.store, this.rule, this.severity, `${manifest.file.relativePath}:${manifest.applicationLine}`, 'android:debuggable="true" is set on the application.', "Remove the attribute and let the build type control it; a release build must never be debuggable."));
    },
  },
  {
    id: "play-cleartext-traffic", store: "play", rule: "Google Play User Data", severity: "suggestion",
    check(project) {
      return manifestsToJudge(project).filter((manifest) => manifest.usesCleartextTraffic === "true")
        .map((manifest) => finding(this.id, this.store, this.rule, this.severity, `${manifest.file.relativePath}:${manifest.applicationLine}`, 'android:usesCleartextTraffic="true" allows plain http to every host.', "Remove it and use https; allow named legacy hosts in a network security config if you must."));
    },
  },
  {
    id: "play-component-exported-missing", store: "play", rule: "Android 12 manifest requirement", severity: "blocking",
    check(project) {
      const target = resolveTargetSdk(project);
      if (target && target.value !== null && target.value < 31) return [];
      const findings = [];
      for (const manifest of manifestsToJudge(project)) {
        const missing = manifest.components.filter((component) => component.hasIntentFilter && component.exported === undefined);
        if (missing.length > 0) findings.push(finding(this.id, this.store, this.rule, this.severity, `${manifest.file.relativePath}:${missing[0].line}`, `${missing.length} component(s) with an intent filter and no android:exported: ${missing.slice(0, MAX_NAMED_COMPONENTS).map((component) => component.name).join(", ")}${missing.length > MAX_NAMED_COMPONENTS ? ` and ${missing.length - MAX_NAMED_COMPONENTS} more` : ""}. The package fails to install on API 31+.`, 'Set android:exported="true" or "false" on each, choosing false unless another app must start it.'));
      }
      return findings;
    },
  },
  {
    id: "play-foreground-service-permissions", store: "play", rule: "Google Play Foreground services", severity: "blocking",
    check(project) {
      const findings = [];
      for (const manifest of manifestsToJudge(project)) {
        const declared = new Set(manifest.permissions.map((permission) => permission.name));
        const services = manifest.components.filter((component) => component.kind === "service" && component.foregroundServiceType);
        if (services.length === 0) continue;
        if (!declared.has("FOREGROUND_SERVICE")) findings.push(finding(this.id, this.store, this.rule, "blocking", `${manifest.file.relativePath}:${services[0].line}`, "A foreground service is declared without android.permission.FOREGROUND_SERVICE; startForeground() throws on every device.", "Add <uses-permission android:name=\"android.permission.FOREGROUND_SERVICE\" />."));
        const reported = new Set();
        for (const service of services) {
          for (const type of service.foregroundServiceType.split("|").map((part) => part.trim())) {
            const permission = FOREGROUND_SERVICE_PERMISSIONS[type];
            if (!permission || declared.has(permission) || reported.has(type)) continue;
            reported.add(type);
            findings.push(finding(this.id, this.store, this.rule, "blocking", `${manifest.file.relativePath}:${service.line}`, `Service ${service.name} declares foregroundServiceType "${type}" without android.permission.${permission}; on API 34+ startForeground() throws SecurityException.`, `Add <uses-permission android:name="android.permission.${permission}" /> and declare the type in Play Console with a video of the feature.`));
          }
          if (service.foregroundServiceType.includes("specialUse") && !reported.has("specialUse-declaration")) {
            reported.add("specialUse-declaration");
            findings.push(finding(this.id, this.store, this.rule, "likely", `${manifest.file.relativePath}:${service.line}`, `Service ${service.name} uses the specialUse foreground service type, which needs a written justification in Play Console.`, "Declare the justification under App content, or move to a defined foreground service type."));
          }
        }
      }
      return findings;
    },
  },
  {
    id: "play-restricted-permission", store: "play", rule: "Google Play Use of app permissions and APIs", severity: "likely",
    check(project) {
      const target = resolveTargetSdk(project);
      const findings = [];
      const judged = manifestsToJudge(project);
      const sources = judged.length > 0
        ? judged.map((manifest) => ({ where: manifest.file.relativePath, permissions: manifest.permissions, componentPermissions: manifest.components.map((component) => component.permission).filter(Boolean) }))
        : (project.expoConfig ? [{ where: `${project.expoConfigFile} expo.android.permissions`, permissions: expoAndroidPermissions(project).map((name) => ({ name, line: 0 })), componentPermissions: [] }] : []);
      for (const source of sources) {
        for (const restricted of RESTRICTED_PERMISSIONS) {
          if (restricted.minimumTargetSdk && target?.value && target.value < restricted.minimumTargetSdk) continue;
          const hits = restricted.names.filter((name) => source.permissions.some((permission) => permission.name === name) || (restricted.componentBound && source.componentPermissions.includes(name)));
          if (hits.length === 0) continue;
          const line = source.permissions.find((permission) => hits.includes(permission.name))?.line;
          findings.push(finding(this.id, this.store, restricted.rule, restricted.severity, line ? `${source.where}:${line}` : source.where, `Declared: ${hits.join(", ")}. ${restricted.message}`, restricted.fix));
        }
      }
      return findings;
    },
  },
  {
    id: "play-ad-id-permission-missing", store: "play", rule: "Google Play Advertising ID", severity: "likely",
    check(project) {
      const ads = findInDependencies(project, ADS_SDK_PATTERN);
      if (!ads) return [];
      const target = resolveTargetSdk(project);
      if (target?.value && target.value < 33) return [];
      const declared = manifestsToJudge(project).some((manifest) => manifest.file.text.includes("com.google.android.gms.permission.AD_ID")) || expoAndroidPermissions(project).includes("com.google.android.gms.permission.AD_ID");
      if (declared) return [];
      return [finding(this.id, this.store, this.rule, this.severity, ads.where, `An ads or attribution SDK is a dependency (${ads.text}) and the manifest does not declare com.google.android.gms.permission.AD_ID; on API 33+ the advertising id comes back as zeros.`, "Add the AD_ID permission and declare the advertising id use in Play Console. The merged manifest may already carry it through the SDK: pass --merged-manifest to check.")];
    },
  },
  {
    id: "play-manifest-not-read", store: "play", rule: "Google Play manifest checks", severity: "unknown",
    check(project) {
      if (!project.hasAndroidProject || project.mergedManifest || manifestsToJudge(project).length > 0) return [];
      return [finding(this.id, this.store, this.rule, this.severity, project.expoConfigFile ?? "project", "No AndroidManifest.xml with an <application> element was found, so permissions, components and foreground services were not checked beyond the Expo configuration.", "Pass --merged-manifest with the build's merged manifest, or prebuild the Android project.")];
    },
  },
];

const ALL_RULES = [...APPLE_RULES, ...SHARED_RULES, ...PLAY_RULES];

/** Runs every rule that applies to the detected platforms and returns the findings sorted by severity. */
export function scanProject(project, { store = "auto" } = {}) {
  const includeApple = project.hasAppleProject && store !== "play";
  const includePlay = project.hasAndroidProject && store !== "apple";
  const findings = [];
  for (const rule of ALL_RULES) {
    if (rule.store === "apple" && !includeApple) continue;
    if (rule.store === "play" && !includePlay) continue;
    if (rule.store === "both" && !includeApple && !includePlay) continue;
    findings.push(...rule.check(project));
  }
  return sortFindings(findings);
}

// ---------------------------------------------------------------------------------------------
// Command line
// ---------------------------------------------------------------------------------------------

function listRules() {
  console.log("id | store | rule | severity");
  for (const rule of ALL_RULES) console.log(`${rule.id} | ${rule.store} | ${rule.rule} | ${rule.severity}`);
}

async function main() {
  const { positional, options } = parseFlags(process.argv.slice(2), { booleanFlags: ["json", "exit-code", "list-rules"], valuedFlags: ["store", "merged-manifest"], usage: USAGE });
  if (options.listRules) { listRules(); return; }
  if (positional.length !== 1) throw new Error(USAGE);
  const store = options.store ?? "auto";
  if (!["apple", "play", "auto"].includes(store)) throw new Error(`--store must be apple, play or auto, not ${store}`);
  const root = resolve(positional[0]);
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`${root} is not a folder`);
  if (options.mergedManifest && !existsSync(options.mergedManifest)) throw new Error(`${options.mergedManifest} does not exist`);

  const project = loadProject(root, { mergedManifestPath: options.mergedManifest ? resolve(options.mergedManifest) : undefined });
  const platforms = [project.hasAppleProject && store !== "play" ? "apple" : null, project.hasAndroidProject && store !== "apple" ? "play" : null].filter(Boolean);
  const nothingChecked = platforms.length === 0;
  const findings = nothingChecked ? [] : scanProject(project, { store });
  const counts = countBySeverity(findings);
  const inputs = { codeFiles: project.codeFiles.length, resourceFiles: project.resourceFiles.length, infoPlists: project.infoPlists.length, privacyManifests: project.privacyManifests.length, androidManifests: project.androidManifests.length, mergedManifest: Boolean(project.mergedManifest), gradleFiles: project.gradleFiles.length, dependencyFiles: project.dependencyFiles.length, expoConfig: Boolean(project.expoConfig) };

  if (options.json) {
    console.log(JSON.stringify({ path: root, platforms, inputs, counts, findings }, null, 2));
  } else {
    printFindings(findings, {
      title: `Project scan: ${root}`,
      headerLines: [
        `Platforms: ${platforms.join(", ") || "none recognised"}. ${inputs.codeFiles} code file(s), ${inputs.infoPlists} Info.plist, ${inputs.privacyManifests} privacy manifest(s), ${inputs.androidManifests} source manifest(s)${inputs.mergedManifest ? ", merged manifest read" : ""}, ${inputs.gradleFiles} Gradle file(s)${inputs.expoConfig ? ", Expo config" : ""}.`,
        ...(project.hasAndroidProject && !project.mergedManifest ? ["Note: the source manifest is the pre-merge view; pass --merged-manifest to read what libraries add."] : []),
        ...(project.hasDynamicExpoConfig && !project.expoConfig ? ["Note: app.config.js/ts cannot be read statically; export it to app.json or check its iOS and Android sections by hand."] : []),
      ],
      emptyMessage: "No findings. Screenshots, declarations, the demo account and the device flows still need a human; see the rules references for what a static read cannot prove.",
    });
    if (nothingChecked) console.error("No iOS or Android project was recognised under this folder, so nothing was checked.");
  }
  process.exit(exitCodeFor(counts, { exitCode: options.exitCode, nothingChecked }));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(2);
  });
}

export { ALL_RULES };
