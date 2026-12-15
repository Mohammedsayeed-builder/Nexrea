const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "this",
  "that",
  "app",
  "application",
  "apk",
  "does",
  "how",
  "what",
  "which",
  "where",
  "when",
  "why",
  "into",
  "about",
  "there",
  "their",
  "have",
  "has",
  "are",
  "was",
  "were",
  "will",
  "would",
  "can",
  "could",
  "should",
  "you",
  "your",
  "use",
  "used",
  "using",
  "work",
  "works",
  "implemented",
  "implementation",
  "find",
  "show",
  "explain",
  "understand",
  "analysis",
  "static",
  "code",
  "class",
  "classes",
  "method",
  "methods",
  "function",
  "functions",
  "part",
  "component",
  "components",
]);

const DOMAIN_TERMS: readonly [RegExp, readonly string[]][] = [
  [/login|log\s*in|sign\s*in|authenticat|credential|password|account/iu, ["Login", "SignIn", "Auth", "Account", "Credential", "Token", "Session"]],
  [/logout|sign\s*out/iu, ["Logout", "SignOut", "Auth", "Session"]],
  [/network|http|api|request|endpoint|server|rest|graphql/iu, ["Http", "Api", "Network", "Request", "Client", "Retrofit", "OkHttp", "Url"]],
  [/storage|preference|database|persist|cache|file|settings/iu, ["Storage", "Preferences", "Database", "Cache", "Room", "Dao", "File"]],
  [/camera|photo|picture|capture|scan/iu, ["Camera", "Photo", "Capture", "Image", "Scanner"]],
  [/location|gps|geofence|map/iu, ["Location", "Gps", "Geofence", "Map"]],
  [/payment|purchase|checkout|billing|subscription|pay/iu, ["Payment", "Billing", "Checkout", "Purchase", "Subscription", "Stripe", "PayPal"]],
  [/media|video|audio|music|player|playback/iu, ["Media", "Player", "Audio", "Video", "ExoPlayer"]],
  [/notification|push|messaging|fcm/iu, ["Notification", "Push", "Messaging", "Firebase", "Fcm"]],
  [/permission|privacy|consent/iu, ["Permission", "Privacy", "Consent"]],
  [/upload|download|share|export|import/iu, ["Upload", "Download", "Share", "Export", "Import"]],
  [/bluetooth|nfc|usb|sensor/iu, ["Bluetooth", "Nfc", "Usb", "Sensor"]],
  [/encrypt|decrypt|crypto|tls|ssl|certificate/iu, ["Crypto", "Encrypt", "Decrypt", "Tls", "Ssl", "Certificate"]],
  [/webview|browser|javascript|web\s*view/iu, ["WebView", "Browser", "Javascript"]],
  [/navigation|screen|activity|fragment|ui|view/iu, ["Activity", "Fragment", "Screen", "Navigation", "View"]],
  [/sync|background|worker|job|service/iu, ["Sync", "Worker", "Service", "Job", "Background"]],
];

export interface SearchTerm {
  readonly term: string;
  readonly weight: number;
  readonly source: "question" | "synonym" | "class-hint";
}

export interface TermSet {
  readonly terms: readonly SearchTerm[];
  readonly class_hint: string | null;
  readonly normalized_question: string;
}

export function extractSearchTerms(question: string): TermSet {
  const normalized = question.trim();
  const classHint =
    /\b[a-z][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*){2,}\b/u.exec(normalized)?.[0] ??
    null;
  const found = new Map<string, SearchTerm>();
  const add = (term: string, weight: number, source: SearchTerm["source"]): void => {
    const cleaned = term.replace(/[^A-Za-z0-9_$.]/gu, "");
    if (cleaned.length < 3 || STOPWORDS.has(cleaned.toLowerCase())) return;
    const existing = found.get(cleaned.toLowerCase());
    if (existing === undefined || existing.weight < weight) {
      found.set(cleaned.toLowerCase(), { term: cleaned, weight, source });
    }
  };
  if (classHint !== null) add(classHint, 10, "class-hint");
  for (const token of normalized.split(/[^A-Za-z0-9_$]+/u)) {
    if (token.length < 3) continue;
    const lower = token.toLowerCase();
    if (STOPWORDS.has(lower)) continue;
    add(token, 3, "question");
    add(token.charAt(0).toUpperCase() + token.slice(1), 2, "question");
    if (token.length <= 6) add(token.toUpperCase(), 1, "question");
  }
  for (const [pattern, terms] of DOMAIN_TERMS) {
    if (!pattern.test(normalized)) continue;
    for (const term of terms) add(term, 2, "synonym");
  }
  const terms = [...found.values()].sort((a, b) => b.weight - a.weight).slice(0, 10);
  return { terms, class_hint: classHint, normalized_question: normalized };
}

const KEYWORD_BONUS: readonly [RegExp, number][] = [
  [/Activity$|Fragment$|Screen$/u, 3],
  [/Service$|Receiver$|Provider$/u, 3],
  [/ViewModel$|Presenter$|Controller$/u, 2],
  [/Repository$|DataSource$|Store$/u, 2],
  [/Api$|Client$|Service$|Network$|Http$/u, 2],
  [/Auth|Login|Session|Account|Credential/u, 2],
  [/Database|Dao|Room|Storage|Preferences|Cache/u, 1],
];

export interface ClassScore {
  readonly score: number;
  readonly matched_terms: readonly string[];
}

export function scoreClass(
  className: string,
  terms: readonly SearchTerm[],
  methodNames: readonly string[],
): ClassScore {
  let score = 0;
  const matched: string[] = [];
  const lowerClassName = className.toLowerCase();
  const simpleName = (className.split(".").pop() ?? className).toLowerCase();
  for (const term of terms) {
    let termScore = 0;
    const needle = term.term.toLowerCase();
    if (lowerClassName.includes(needle)) termScore += 4;
    if (simpleName.includes(needle)) termScore += 2;
    for (const method of methodNames.slice(0, 200)) {
      if (method.toLowerCase().includes(needle)) {
        termScore += 2;
        break;
      }
    }
    if (termScore > 0) {
      matched.push(term.term);
      score += termScore * Math.max(1, term.weight / 2);
    }
  }
  for (const [pattern, bonus] of KEYWORD_BONUS) {
    if (pattern.test(className)) {
      score += bonus;
      break;
    }
  }
  return { score: Math.round(score * 10) / 10, matched_terms: matched };
}

export function scoreMethod(methodName: string, terms: readonly SearchTerm[]): number {
  let score = 0;
  for (const term of terms) {
    if (methodName.toLowerCase().includes(term.term.toLowerCase())) score += 4;
  }
  if (/onCreate|onStart|onResume|onClick|onReceive|onBind|onNewIntent/u.test(methodName)) {
    score += 3;
  }
  if (/load|fetch|login|auth|sign|request|send|upload|download|save|read|write|init/u.test(methodName)) {
    score += 2;
  }
  return score;
}
