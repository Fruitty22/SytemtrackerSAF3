// Reads messy chat wording the way a person would, before either assistant
// (the AI or the built-in one) works on it:
//   - Singlish / chat short forms: "hw many veh got prob ah", "tmr", "cdr", "5t", "pls"
//   - spelling mistakes in vehicle types, commander names and fleet words
//     ("vamtacc" -> VAMTAC, "readyness" -> readiness, "jungwo" -> Jungwoo)
// It never changes MIDs, dates or values such as Y / N / u/s (those mean
// something to a change), and it says what it corrected so the reply can show it.

// chat short forms -> plain words (whole words only, case ignored)
const SHORT = [
  [/\b(hw|hww|hoe)\s+(many|much)\b/gi, "how $2"],
  [
    /\bhm\b(?=\s+(veh|vehicles?|cars?|are|is|got|have|keys?|of)\b)/gi,
    "how many",
  ],
  [/\b(wat|wht|wut|whut)\b/gi, "what"],
  [/\b(whr|wer|whre|wheres)\b/gi, "where"],
  [/\b(whch|wich|wch|whic)\b/gi, "which"],
  [/\b(pls|plz|plez|plss)\b/gi, "please"],
  [
    /\b(veh|vehs|vec|vecs|vehical|vehicals|vehicel|vehicels|vehs|vehi|vehcile|vehciles)\b/gi,
    "vehicles",
  ],
  [/\b(tmr|tmrw|tml|tmw|2moro|tomoro|tmrrw)\b/gi, "tomorrow"],
  [/\b(ytd|ystd|yday|ytdy)\b/gi, "yesterday"],
  [/\b(tdy|tday|2day|tday)\b/gi, "today"],
  [
    /\b(cdr|comd|comdr|cmdr|commdr|commandr|commader|comander)s?\b/gi,
    "commander",
  ],
  [/\b(\d{1,2})\s*-?\s*(?:t|tonn?ers?|tonnes?)\b/gi, "$1 ton"],
  [/\bkeyin\b/gi, "key in"],
  [/\bkeyout\b/gi, "key out"],
  [/\b(abt|abit)\b/gi, "about"],
  [/\bw\/o\b/gi, "without"],
  [/\b(thx|tq|ty|tks|thks|tqvm)\b/gi, "thanks"],
  [/\b(prob|probs|prblm|prblms|problm|problms|isu|issu)\b/gi, "problems"],
  [/\b(rdy|redy)\b/gi, "ready"],
  [/\b(mtc|mtce|maint)\b/gi, "maintenance"],
  [/\b(bkg|bking)\b/gi, "booking"],
  [/\b(ava|avail|avl|avlb)\b(?!\s*status)/gi, "available"],
  [/\b(unavail|unava|un-ava|n\.?a\.?v\.?a\.?)\b/gi, "unavailable"],
  [/\b(dunno|idk|dk)\b/gi, "don't know"],
  [/\b(nvm|nevermind)\b/gi, "never mind"],
  // "which vehicles got problem", "got VOR or not" -> "have"
  [
    /\bgot\b(?=\s+(problems?|issues?|vor|blank|tasking|any|n\b|items?|keys?|bookings?))/gi,
    "have",
  ],
  [/\b(or not|anot|onot)\s*\??$/gi, "?"],
  [/(?<![a-z0-9/])r(?=\s+[a-z]{3,})/gi, "are"],
  [/(?<![a-z0-9/])u(?![a-z0-9/])/gi, "you"],
];

// Singlish particles and filler at the edges of words - dropped
const PARTICLES =
  /(?<![a-z0-9/])(lah|la|leh|lor|liao|sia|hor|meh|ah|ar|bro|brother|boss|eh|oi|hmm+|erm+|uh+)(?![a-z0-9/])[!?.,]*/gi;

// words the fleet assistant cares about (spelling mistakes are fixed towards these)
const FLEET_WORDS = [
  "available",
  "unavailable",
  "deployed",
  "serviceable",
  "readiness",
  "summary",
  "overview",
  "vehicles",
  "commander",
  "commanders",
  "worksheet",
  "tasking",
  "overseas",
  "standby",
  "workshop",
  "servicing",
  "maintenance",
  "blocked",
  "booking",
  "bookings",
  "calendar",
  "disregard",
  "disregards",
  "criteria",
  "problems",
  "reasons",
  "outstanding",
  "detail",
  "tomorrow",
  "yesterday",
  "breakdown",
  "compare",
  "ranking",
  "insights",
  "analyse",
  "analysis",
  "priority",
  "upcoming",
  "expired",
  "ending",
];

// English words that look like fleet words but must stay as they are
const KEEP = new Set(
  `about above after again against all also always among another answer anyone anything around asked because before
  being below between both bring cannot change check clear could daily delete detail different doing done during each
  either else enough every everything fixed first found from give going good great have having help here himself into
  just know last later least like list little long look made make many maybe mean might more most much must need never
  next none nothing number often only other ours over people place please pretty quick quite rather really right same
  seem should show since some something still such sure take tell than thank thanks that their them then there these
  they thing think this those though through today together tonight total under until upon very want week well were
  what when where which while whole will with within without would year your yours vehicle type types status ready
  overall broken spoil spoilt keys slot slots press`.split(/\s+/),
);

// Damerau-Levenshtein distance (a swapped pair of letters counts as one mistake)
export function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [
    i,
    ...Array(b.length).fill(0),
  ]);
  for (let j = 1; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

// how many mistakes a word of this length may have and still be "the same word"
const allowed = (len) => (len <= 4 ? 0 : len <= 7 ? 1 : 2);

// the closest word in `vocab`, if it is clearly the one meant (no tie)
function closestWord(word, vocab) {
  const w = word.toLowerCase();
  const max = allowed(w.length);
  if (!max) return null;
  let best = null;
  let bestD = Infinity;
  let tie = false;
  for (const v of vocab) {
    if (Math.abs(v.length - w.length) > max) continue;
    const dist = editDistance(w, v);
    if (dist < bestD) {
      best = v;
      bestD = dist;
      tie = false;
    } else if (dist === bestD && v !== best) tie = true;
  }
  return best && bestD > 0 && bestD <= max && !tie ? best : null;
}

// understand(question, { types, names }) -> { text, fixes }
//   types: vehicle types this user can see (e.g. "VAMTAC CREW", "AGILIS AUTO (LUV)")
//   names: commander / worksheet names this user can see
//   fixes: ['"vamtacc" as VAMTAC', ...] - spelling corrections only (not short forms)
export function understand(question, { types = [], names = [] } = {}) {
  let text = String(question ?? "");
  for (const [re, to] of SHORT) text = text.replace(re, to);
  text = text
    .replace(PARTICLES, " ")
    .replace(/\s{2,}/g, " ")
    .trim();

  // the words that make up the user's own types and names, as they are written there
  const proper = new Map(); // lower -> as written
  for (const n of [...types, ...names]) {
    for (const w of String(n).split(/[^A-Za-z]+/))
      if (w.length >= 4) proper.set(w.toLowerCase(), w);
  }
  const vocab = [...new Set([...FLEET_WORDS, ...proper.keys()])];
  const known = new Set(vocab);

  const fixes = [];
  text = text.replace(/[A-Za-z][A-Za-z']*/g, (word) => {
    const lower = word.toLowerCase();
    if (
      lower.length < 5 ||
      known.has(lower) ||
      KEEP.has(lower) ||
      /'/.test(lower)
    )
      return word;
    const hit = closestWord(lower, vocab);
    if (!hit) return word;
    const out = proper.get(hit) ?? hit;
    fixes.push(`"${word}" as ${proper.has(hit) ? out.toUpperCase() : out}`);
    return /^[A-Z]+$/.test(word) ? out.toUpperCase() : out;
  });
  return { text, fixes: [...new Set(fixes)].slice(0, 4) };
}
