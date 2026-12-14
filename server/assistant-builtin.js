// The BUILT-IN assistant: no AI service, no API key, nothing leaves the app, free.
//
// It understands the common things people ask, with simple rules:
//   - how-to questions        -> the matching part of the user guide (assistant-guide.js)
//   - "how many / summary"    -> live counts
//   - "which are unavailable / on tasking / 6 TON GS" -> lists
//   - "21714" / "why is 21714 down" -> that vehicle
//   - "set 21714 aircon N", "put 21717 on tasking XCA", "clear VOR on 21718",
//     "21714 tyres Y and MLC N" -> change cards (saved only after Confirm)
// It uses the same tools (and the same permission checks) as the AI assistants.
import { HELP_GUIDE } from "./assistant-guide.js";
import {
  BLOCK_FIELDS,
  MAINTENANCE_FIELDS,
  DEPLOY_LABELS,
} from "../shared/config.js";
import { closest, compact } from "./assistant-fuzzy.js";
import { understand } from "./assistant-understand.js";

// ---------------------------------------------------------------- help search

const STOP = new Set(
  "a an the to of in on for and or is are do does how i my me we can what which where when why you your it this that with be by from at as page vehicle vehicles".split(
    " ",
  ),
);
const words = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => w.replace(/(ing|ed|es|s)$/, ""));

// the guide split into sections: [{ title, text, words }]
const SECTIONS = (() => {
  const out = [];
  let current = null;
  for (const line of HELP_GUIDE.split("\n")) {
    const h = /^(#{2,3})\s+(.*)$/.exec(line);
    if (h) {
      current = { title: h[2].trim(), lines: [] };
      out.push(current);
    } else if (current && line.trim()) current.lines.push(line);
  }
  return out.map((s) => ({
    ...s,
    text: s.lines.join("\n"),
    words: new Set(words(`${s.title} ${s.title} ${s.lines.join(" ")}`)),
  }));
})();

// For the AI: the guide's section titles, and one section by (part of) its title or keywords
export const guideTitles = () => SECTIONS.map((x) => x.title);
export function guideSection(topic) {
  const t = String(topic ?? "")
    .toLowerCase()
    .trim();
  const byTitle =
    SECTIONS.find((x) => x.title.toLowerCase().includes(t)) ??
    SECTIONS.find((x) => t.includes(x.title.toLowerCase().split(/[ (:]/)[0]));
  if (byTitle) return `${byTitle.title}\n${byTitle.text}`;
  return (
    helpAnswer(t) ??
    `No guide section for "${topic}". Sections: ${guideTitles().join("; ")}`
  );
}

function helpAnswer(question) {
  const q = words(question);
  if (!q.length) return null;
  const scored = SECTIONS.map((s) => {
    const titleWords = new Set(words(s.title));
    const score = q.reduce(
      (n, w) => n + (s.words.has(w) ? 1 : 0) + (titleWords.has(w) ? 2 : 0),
      0,
    );
    return { s, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  if (!scored.length || scored[0].score < Math.min(2, q.length)) return null;
  const best = scored[0].s;
  const also = scored
    .slice(1, 3)
    .filter((x) => x.score >= scored[0].score - 1)
    .map((x) => x.s.title);
  return `**${best.title}**\n${best.text}${also.length ? `\n\nSee also: ${also.join(", ")}.` : ""}`;
}

// how-to topics -> the guide section that answers them (first match wins)
const HOWTO = [
  [
    /\b(import|upload|excel file|commanders?'? files?|macro)/,
    "Importing Excel",
  ],
  [/\b(book|booking|calendar|schedul)/, "Calendar"],
  [
    /\b(password|username|display name|log ?out|log ?in|sign ?up|account)/,
    "Accounts and roles",
  ],
  [/\b(export|download)/, "Exporting"],
  [/\b(worksheet|claim|my sheet)/, "Worksheets"],
  [/\b(disregard|ignore.*type)/, "Manage Disregards"],
  [/\b(criteria|new column|classif)/, "Manage Criteria"],
  [/\b(y\/n|maintenance|aircon|tyres?|mlc|avi|item)/, "Edit Maintenance Level"],
  [
    /\b(block|unblock|vor|tasking|standby|overseas|tloan|self drive)/,
    "Edit Blocked Vehicles",
  ],
  [
    /\b(add|new|edit|delete|remove|assign|filter).*\bvehicle|vehicle.*\b(add|edit|delete|remove|assign)/,
    "Manage Vehicles",
  ],
  [/\b(dashboard|readiness)/, "Fleet Commander Dashboard"],
  [/\b(phone|mobile|menu)/, "Accounts and roles"],
  [/\b(assistant|chat|bot)/, "This assistant"],
];

// ---------------------------------------------------------------- field names in free text

const ALIASES = {
  "VOR STATUS": ["vor"],
  "SELF DRIVE": ["selfdrive", "self-drive"],
  TLOAN: ["t loan", "t-loan"],
  "SAFETY BELTS / STRAP": [
    "safety belt",
    "safety belts",
    "seat belt",
    "seat belts",
    "seatbelt",
    "belts",
    "strap",
  ],
  "KEY/FUEL TAG": ["fuel tag", "key tag", "key fuel tag"],
  "WHEEL-CHOKE": ["wheel chock", "wheel choke", "chock"],
  "SEATS CONDITION": ["seats", "seat condition"],
  "CUSHION COVER": ["cushion"],
  "P-PLATE": ["p plate", "pplate"],
  "AVI SLIP": ["avi"],
  "VC STICKER": ["vc"],
  "BII TOOL": ["bii"],
  FE: ["fire extinguisher"],
  TYRES: ["tyre", "tire", "tires"],
  AIRCON: ["air con", "air-con", "aircond"],
  CLEANINESS: ["cleanliness", "clean"],
};

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const phraseRe = (phrase) =>
  new RegExp(
    `(?<![a-z0-9])${phrase
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
      .map(esc)
      .join("[\\s\\-/_.]*")}(?![a-z0-9])`,
    "i",
  );

function fieldMatchers() {
  const list = [
    ...BLOCK_FIELDS.map((f) => ({ name: f.name, kind: "block" })),
    ...MAINTENANCE_FIELDS.map((name) => ({ name, kind: "maintenance" })),
  ];
  const out = [];
  for (const f of list) {
    for (const p of [f.name, ...(ALIASES[f.name] ?? [])]) {
      if (p.replace(/[^a-z0-9]/gi, "").length < 2) continue;
      out.push({ ...f, phrase: p, re: phraseRe(p), len: p.length });
    }
  }
  return out.sort((a, b) => b.len - a.len); // "IVC 2" before "IVC", "VOR STATUS" before "VOR"
}

// every field mentioned in a piece of text: [{ name, kind, index, end }]
export function findFields(text) {
  const found = [];
  const taken = [];
  for (const m of fieldMatchers()) {
    const hit = m.re.exec(text);
    if (!hit) continue;
    const start = hit.index;
    const end = start + hit[0].length;
    if (taken.some(([a, b]) => start < b && end > a)) continue; // inside a longer match
    if (found.some((f) => f.name === m.name)) continue;
    taken.push([start, end]);
    found.push({ name: m.name, kind: m.kind, index: start, end });
  }
  // typos: "aircond", "p platee", "cleanliness", "canopi" -> closest field (1-3 words at a time)
  const words = [...text.matchAll(/[a-z0-9]+/gi)].map((m) => ({
    w: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
  const targets = fieldMatchers().map((m) => ({
    key: compact(m.phrase),
    value: m.name,
    kind: m.kind,
  }));
  for (let n = 1; n <= 3; n += 1) {
    // smallest span first, so "whel choke y" keeps its "y"
    for (let i = 0; i + n <= words.length; i += 1) {
      const span = words.slice(i, i + n);
      const start = span[0].start;
      const end = span[n - 1].end;
      if (span.some((x) => /^\d{3,}$/.test(x.w))) continue; // MIDs, dates
      if (n > 1 && span[n - 1].w.length === 1) continue; // a trailing Y / N is the value
      if (taken.some(([a, b]) => start < b && end > a)) continue;
      const hit = closest(span.map((x) => x.w).join(""), targets);
      if (!hit || found.some((f) => f.name === hit.value)) continue;
      taken.push([start, end]);
      found.push({
        name: hit.value,
        kind: hit.kind,
        index: start,
        end,
        fuzzy: text.slice(start, end),
      });
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

const YES =
  /^(y|yes|ok|okay|good|pass|passed|serviceable|svc|done|fixed|present|have|got|✓)$/i;
const NO =
  /^(n|no|not ok|bad|fail|failed|faulty|unserviceable|u\/s|us|missing|broken|spoilt|expired|❌)$/i;
const CLEAR =
  /\b(clear|clears|cleared|remove|removed|unblock|unblocked|release|released|reset|blank|empty|delete|cancel|off)\b/i;
const CHANGE =
  /\b(set|mark|change|update|put|make|clear|remove|unblock|release|reset|assign|send|move|is now|now|to [yn])\b/i;

// ---------------------------------------------------------------- the assistant

// typo corrections made while reading this question ("read 'vamtacc' as VAMTAC")
let NOTES = [];

export function runBuiltin({ question, tools, today, user, prev = null }) {
  const h = tools.handlers;
  NOTES = [];
  // messy wording -> plain words first ("hw many veh got prob ah", "vamtacc", "tmr")
  const understood = understand(question.trim(), {
    types: h._types?.() ?? [],
    names: h._names?.() ?? [],
  });
  for (const f of understood.fixes) NOTES.push(`read ${f}`);
  let text = understood.text;
  let lower = text.toLowerCase();

  if (
    /^(hi|hello|hey|good (morning|afternoon|evening)|yo|sup)\b[\s!.]*$/i.test(
      text,
    )
  ) {
    return reply(
      `Hi ${user.name}! Ask me how to use a page, about your vehicles ("which are unavailable?"), or for a change ("set 21714 aircon N").`,
    );
  }
  if (/^(thanks|thank you|ok|okay|noted|great|cool)\b[\s!.]*$/i.test(text))
    return reply("You're welcome!");

  // "what does DEPLOYED mean", "what is a disregard"
  const term =
    /\b(?:what(?:'s| is| are| does)?|meaning of|define)\s+(?:an?\s+|the\s+)?([a-z /-]+?)(?:\s+mean)?\s*\??$/i
      .exec(text)?.[1]
      ?.toLowerCase()
      .trim();
  const GLOSSARY = [
    [
      /^(deployed|available|unavailable|ava|not ava|status|serviceable)/,
      "Vehicle status (how AVAILABLE / NOT AVAILABLE is worked out - same as the Excel criteria)",
    ],
    [/^disregard/, "Manage Disregards (everyone)"],
    [
      /^(key ?press|keypress|ekms|key in|key out|detail|outstanding)/,
      "Key Press (KHATIB only, beta)",
    ],
    [/^(to do|todo|what's holding)/, "Fleet Commander Dashboard (everyone)"],
    [/^(hand ?over|rename worksheet)/, "Accounts (Admin)"],
    [/^criteri/, "Manage Criteria (Admin)"],
    [
      /^(blocked|blocked field|vor|vor status|tasking|standby|tloan|self drive|overseas)/,
      "Vehicle status (how AVAILABLE / NOT AVAILABLE is worked out - same as the Excel criteria)",
    ],
    [
      /^(maintenance|item|y\/?n|maintenance item)/,
      "Vehicle status (how AVAILABLE / NOT AVAILABLE is worked out - same as the Excel criteria)",
    ],
    [/^(worksheet|sheet|claim)/, "Worksheets (Fleet Commanders)"],
    [/^(booking|calendar)/, "Calendar (Manage Vehicles -> View: Calendar)"],
    [/^(admin|commander|fleet commander|role)/, "Accounts and roles"],
  ];
  const glossary = term && GLOSSARY.find(([re]) => re.test(term));
  if (glossary) {
    const sec = SECTIONS.find((x) => x.title === glossary[1]);
    if (sec) return reply(`**${sec.title}**\n${sec.text}`);
  }

  // MIDs mentioned (3+ digits, or things like "MID 155") that this user can see
  const candidates = [
    ...new Set(
      (text.match(/\b[A-Z]{0,3}\d{3,7}[A-Z]?\b/gi) ?? []).map((m) =>
        m.toUpperCase(),
      ),
    ),
  ];
  const midMention = /\bmid\s*(?:no\.?|number)?\s*:?\s*([a-z0-9-]+)/gi;
  for (const m of text.matchAll(midMention))
    candidates.push(m[1].toUpperCase());
  let known = candidates.length
    ? h
        .search_vehicles({ mids: candidates, limit: 200 })
        .vehicles.map((v) => v.mid)
    : [];
  // "those", "them", "these vehicles" -> the vehicles of the last list
  const scoped =
    !candidates.length &&
    prev?.lastList?.mids?.length &&
    /\b(those|them|these|they|that list|the same (vehicles|ones)|same ones)\b/i.test(
      lower,
    );
  if (scoped) {
    known =
      h
        .search_vehicles({ mids: prev.lastList.mids, limit: 200 })
        .vehicles?.map((v) => v.mid) ?? [];
    // "set canopy N on those" -> read it as "set canopy N" for those vehicles
    text = text
      .replace(
        /\s*\b(on|for|to|of|in)?\s*\b(all\s+)?(those|them|these|they|that list|the same (vehicles|ones)|same ones)(\s+vehicles)?\b/gi,
        " ",
      )
      .replace(/\s+/g, " ")
      .trim();
    lower = text.toLowerCase();
  }
  const unknownMids = candidates.filter(
    (m) => /^\d{3,7}$/.test(m) && !known.includes(m),
  );
  const fields = findFields(text);
  for (const f of fields)
    if (f.fuzzy) NOTES.push(`read "${f.fuzzy}" as ${f.name}`);

  // ---- key press (KHATIB): "where is the key for 21717", "which keys are out", "key out 22028 for detail"
  const keyTalk =
    /\b(keys?|key ?press|keypress|ekms|slots?)\b/i.test(lower) ||
    /\bkey(ed)?\s*(in|out)\b/i.test(lower);
  if (keyTalk && !/\bhow (do|can|to|does)\b/i.test(lower) && h.key_press) {
    const mids = candidates.filter((m) => /^\d{3,7}$/.test(m));
    const move =
      /\bkey(?:ed)?\s*(out|in)\b/i.exec(lower) ??
      /\b(take|book|draw|sign)\s+(?:out\s+)?(?:the\s+)?keys?\b.*?\b(out)\b/i.exec(
        lower,
      ) ??
      /\b(return|put back|book in|sign in)\b/i.exec(lower);
    if (move && mids.length && /\b(key|keys|keyed)\b/i.test(lower)) {
      const to =
        /\b(in|return|put back|book in|sign in)\b/i.test(move[0]) &&
        !/\bout\b/i.test(move[0])
          ? "in"
          : "out";
      const category = /\bdetail\b/i.test(lower)
        ? "DETAIL"
        : /\bict\b/i.test(lower)
          ? "ICT"
          : /\bworkshop|vor\b/i.test(lower)
            ? "WORKSHOP"
            : /\b(duty|tasking)\b/i.test(lower)
              ? "DUTY"
              : undefined;
      const remarks =
        /\b(?:for|remarks?:?)\s+(?!detail\b|duty\b|ict\b|workshop\b)(.{3,60})$/i
          .exec(text)?.[1]
          ?.trim();
      const lines = [];
      for (const mid of mids.slice(0, 10)) {
        const r = h.propose_key_move({ mid, to, category, remarks });
        lines.push(
          r.error
            ? `- ${r.error}`
            : `- **${mid}**: ${to === "out" ? `take it from **${r.where}**, out for **${r.outFor}**` : `put it back in **${r.where}**`}`,
        );
      }
      return reply(
        `Here's the key ${to} - check and press **Confirm** to save.\n${lines.join("\n")}`,
      );
    }
    if (mids.length) {
      const lines = mids.slice(0, 8).map((mid) => {
        const r = h.key_press({ mid });
        if (r.error) return `- ${r.error}`;
        const v = r.vehicle;
        return `- **${v.mid}** (${v.type}): **${v.box.replace("KHATIB ", "")} · Slot ${v.slot}** - **${v.key}**${v.outFor ? ` for ${v.outFor}` : ""}${v.remarks ? ` · ${v.remarks}` : ""}${v.outstanding ? ` · outstanding: should be ${v.shouldBe}` : ""}`;
      });
      return reply(lines.join("\n"));
    }
    const list = /\boutstanding|mismatch|don'?t match|wrong\b/i.test(lower)
      ? "outstanding"
      : /\bdetail\b/i.test(lower)
        ? "detail"
        : /\bict\b/i.test(lower)
          ? "ict"
          : /\bworkshop\b/i.test(lower)
            ? "workshop"
            : /\b(duty|tasking)\b/i.test(lower)
              ? "duty"
              : /\b(out|taken|drawn)\b/i.test(lower) &&
                  !/\bhow many\b/i.test(lower)
                ? "out"
                : "summary";
    const r = h.key_press({ list });
    if (r.error) return reply(r.error);
    const t = r.totals;
    const head =
      `**${t.keyIn}** of **${t.slotsTaken}** key slots have the key in, **${t.keyOut}** out` +
      ` (DUTY ${t.byOutFor.DUTY}, DETAIL ${t.byOutFor.DETAIL}, ICT ${t.byOutFor.ICT}, WORKSHOP ${t.byOutFor.WORKSHOP}). **${t.outstanding}** outstanding.`;
    if (list === "summary") {
      return reply(
        [
          head,
          ...t.boxes.map(
            (b) =>
              `- **${b.box.replace("KHATIB ", "")}**: ${b.keyIn} / ${b.taken} in (${b.slots} slots)${b.outstanding ? ` · ${b.outstanding} outstanding` : ""}`,
          ),
          `Last daily check: ${t.lastCheck}`,
        ].join("\n"),
      );
    }
    if (!r.found)
      return reply(
        `${head}\n\nNo ${list === "out" ? "keys out" : `${list} keys`} right now.`,
      );
    const rows = r.vehicles.map(
      (v) =>
        `- **${v.mid}** ${v.type} · ${v.box.replace("KHATIB ", "")} slot ${v.slot}${list === "outstanding" ? ` · key press: ${v.key}, should be ${v.shouldBe}` : `${v.outFor ? ` · ${v.outFor}` : ""}${v.remarks ? ` · ${v.remarks}` : ""}`}`,
    );
    return reply(
      `**${r.found}** ${list === "out" ? "key(s) out" : `${list} key(s)`}:\n${rows.join("\n")}${r.found > r.shown ? `\n...and ${r.found - r.shown} more.` : ""}`,
    );
  }

  // ---- follow-ups on the last change: "undo", "same for luv", "do the same for 21718"
  const last = prev?.lastAction;
  if (
    /^\s*(undo|revert|reverse|put it back|change it back|cancel (that|the last) change)\b/i.test(
      lower,
    )
  ) {
    if (!last?.items?.length)
      return reply("There's no change from this chat to undo.");
    if (!last.undo?.length)
      return reply(
        "I can't undo a booking or a new vehicle from the chat - delete it on the Calendar or Manage Vehicles page.",
      );
    const results = last.undo.map(
      (u) => h[u.tool]?.(u.input) ?? { error: "Can't undo that." },
    );
    const bad = results.filter((r) => !r.prepared).map((r) => r.error);
    if (!results.some((r) => r.prepared))
      return reply(`Nothing to undo: ${bad[0]}`);
    return reply(
      `Here is the undo - press **Confirm** to put it back the way it was.${bad.length ? `\n- ${bad.join("\n- ")}` : ""}`,
    );
  }
  const sameAsks =
    /\b(same|likewise)\b|\b(too|also|as well)\s*[.!?]*$|^\s*(and|also|now)\s+(for\s+)?\S+/i.test(
      lower,
    );
  if (last?.items?.length && sameAsks && !fields.length) {
    const first = last.items[0];
    const mids = [
      ...new Set(
        (text.match(/\b[A-Z]{0,3}\d{3,7}[A-Z]?\b/gi) ?? []).map((m) =>
          m.toUpperCase(),
        ),
      ),
    ];
    let out = [];
    if (first.tool === "propose_disregard") {
      const target = text
        .replace(
          /\b(do|the|same|thing|likewise|for|with|to|and|also|too|as well|please|pls|now|again|it|that|every|all)\b/gi,
          " ",
        )
        .replace(/[^a-z0-9() -]+/gi, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!target)
        return reply('Same for which vehicle type? e.g. "same for luv".');
      out = [
        h.propose_disregard({
          type: target,
          ignore: first.input.ignore,
          count: first.input.count,
        }),
      ];
    } else if (
      first.tool === "propose_vehicle_change" ||
      first.tool === "propose_booking"
    ) {
      if (!mids.length)
        return reply('Same for which vehicle? e.g. "same for 21718".');
      if (first.tool === "propose_booking")
        out = [h.propose_booking({ ...first.input, mids })];
      else {
        const { mid: _m, ...change } = first.input;
        out = mids.map((mid) => h.propose_vehicle_change({ mid, ...change }));
      }
    }
    if (out.length) {
      const ok = out.filter((r) => r.prepared);
      if (!ok.length) return reply(out[0].error);
      const errs = out.filter((r) => !r.prepared).map((r) => `- ${r.error}`);
      return reply(
        `Same change prepared - check and press **Confirm** to save.${errs.length ? `\n${errs.join("\n")}` : ""}`,
      );
    }
  }

  // ---- 0. a booking: "book 21714 21717 for tasking XCA tomorrow", "book 21714 servicing 12/11 to 14/11"
  if (
    /\b(book|booking|reserve|schedule)\b/i.test(lower) &&
    (known.length || unknownMids.length) &&
    !/\bhow\b/i.test(lower)
  ) {
    if (!known.length)
      return reply(
        `I can't find vehicle ${unknownMids.join(", ")} among the vehicles you can see.`,
      );
    const kind = /servic/i.test(lower)
      ? "servicing"
      : /maint/i.test(lower)
        ? "maintenance"
        : /\b(remind|note|other)\b/i.test(lower)
          ? "other"
          : "tasking";
    const dates = findDates(text, today);
    if (!dates.length) {
      return reply(
        `Which date? e.g. "book ${known[0]} for ${kind} XCA tomorrow" or "... 12/11 to 14/11".`,
      );
    }
    const start = dates[0];
    const end = dates[1] && dates[1] >= start ? dates[1] : start;
    // the tasking / title words: what's left after taking out MIDs, dates and filler
    const rest = text
      .replace(
        /\b(book|booking|reserve|schedule|please|pls|for|on|from|to|until|till|and|the|vehicles?|mid|tasking|servicing|service|maintenance|reminder|other|today|tomorrow|tmr|tmrw|next|this|week|day|mon(day)?|tue(sday)?|wed(nesday)?|thu(rsday)?|fri(day)?|sat(urday)?|sun(day)?)\b/gi,
        " ",
      )
      .replace(
        /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?\b|\b\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/gi,
        " ",
      )
      .replace(/\b[A-Z]{0,3}\d{3,7}[A-Z]?\b/gi, " ")
      .replace(/[^a-z0-9'/() -]+/gi, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase();
    const title = rest || kind.toUpperCase();
    const r = h.propose_booking({
      kind,
      title,
      start,
      end,
      mids: known,
      tasking: kind === "tasking" ? title : undefined,
    });
    if (!r.prepared)
      return reply(`I couldn't prepare that booking: ${r.error}`);
    return reply(
      `Here is the booking - check and press **Confirm** to save.${unknownMids.length ? `\n- Not found: ${unknownMids.join(", ")}` : ""}`,
    );
  }

  // ---- 0b. disregards for a whole vehicle TYPE: "ignore p plate for all mb g300",
  //          "don't count aircon for 6 tonners", "count canopy again for luv", "disregard FE for every vehicle"
  //          criteria (Admin): "make aircon a maintenance criteria", "stop using IVC 2 as a criteria"
  const howQ = /^\s*(how|what|why|where|can i|how do)\b/i.test(lower);
  const COUNT_AGAIN =
    /\b(count\w*\s+(?:\S+\s+){0,4}again|start counting|un-?ignore|stop ignoring|don'?t ignore|do not ignore|re-?count|include|undisregard|remove .*disregard)\b/i;
  const IGNORE =
    /\b(disregard\w*|ignore\w*|don'?t count|do not count|not count(ed)?|stop counting|exclude|skip)\b/i;
  const wantsCriteria =
    /\bcriteri/i.test(lower) &&
    !howQ &&
    /\b(make|set|change|add|remove|delete|stop|turn|as|to|into|be)\b/i.test(
      lower,
    );
  if (wantsCriteria && fields.length) {
    const category =
      /\b(not a|no longer|stop|never|ignore|remove|delete)\b/i.test(lower)
        ? /\b(remove|delete)\b/i.test(lower)
          ? null
          : "IGNORE"
        : /\bblock/i.test(lower)
          ? "BLOCKED"
          : /\b(maint|y\/?n|item)/i.test(lower)
            ? "MAINTENANCE"
            : null;
    const remove = /\b(remove|delete)\b/i.test(lower);
    if (!category && !remove)
      return reply(
        'Which category? e.g. "make AIRCON a maintenance criteria", "make BATTERY a blocked criteria" or "stop using IVC 2 as a criteria".',
      );
    const r = h.propose_criteria(
      remove
        ? { remove: fields.map((f) => f.name) }
        : { set: fields.map((f) => ({ name: f.name, category })) },
    );
    if (!r.prepared) return reply(r.error);
    return reply(
      "Here is the criteria change - it applies to **every vehicle in this node**. Check and press **Confirm** to save.",
    );
  }
  if (
    !howQ &&
    !known.length &&
    fields.length &&
    (IGNORE.test(lower) || COUNT_AGAIN.test(lower))
  ) {
    const again = COUNT_AGAIN.test(lower);
    const everyType =
      /\b(every|all|whole)\s+(vehicles?|types?|fleet)\b|\bwhole fleet\b|\bfor (all|everything|everyone)\s*$/i.test(
        lower,
      );
    // the type words: what's left after taking out the field names and the verbs
    let rest = text;
    for (const f of [...fields].sort((a, b) => b.index - a.index))
      rest = rest.slice(0, f.index) + " " + rest.slice(f.end);
    rest = rest
      .replace(new RegExp(COUNT_AGAIN.source, "gi"), " ")
      .replace(new RegExp(IGNORE.source, "gi"), " ")
      .replace(
        /\b(please|pls|can you|could you|for|on|of|in|the|all|every|whole|fleet|vehicles?|types?|items?|fields?|criteria|and|again|from|now|to|be|as|it|them|type)\b/gi,
        " ",
      )
      .replace(/[^a-z0-9() -]+/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    const typeQuery =
      everyType && !rest ? "all" : rest || matchType(text, h) || "";
    if (!typeQuery)
      return reply(
        `For which vehicle type? e.g. "ignore ${fields[0].name} for all MB G300" or "... for every vehicle".`,
      );
    const names = fields.map((f) => f.name);
    const r = h.propose_disregard(
      again
        ? { type: typeQuery, count: names }
        : { type: typeQuery, ignore: names },
    );
    if (!r.prepared)
      return reply(
        r.error.replace(
          / Ask the user which one\.$/,
          " Which one did you mean?",
        ),
      );
    const lines = r.cards.map(
      (c) =>
        `- **${c.type}**: ${c.vehicles} vehicle${c.vehicles === 1 ? "" : "s"}${Object.entries(
          c.statusChanges,
        )
          .map(([k, n]) => `, ${n} go ${k}`)
          .join("")}`,
    );
    return reply(
      `${again ? "Count again" : "Stop counting"} **${names.join(", ")}** for every vehicle of ${r.cards.length === 1 ? "this type" : "these types"}:\n${lines.join("\n")}\n\nCheck each card and press **Confirm** to save.`,
    );
  }

  // ---- 0c. vague changes: ask back with choices instead of guessing
  //   "unblock 21714" / "fix 21714" / "settle 21714" -> one choice per thing that stops it
  //   "block 21714"                                     -> which field?
  //   "set aircon N" (no vehicle)                       -> on which vehicles?
  const vagueFix =
    /\b(unblock|fix|settle|sort out|sort|clear|release|make (it |them )?(available|ava|ready))\b/i.test(
      lower,
    ) && !howQ;
  const vagueBlock =
    /\b(block|take (it |them )?out|make (it |them )?(unavailable|not available))\b/i.test(
      lower,
    ) &&
    !/\bunblock\b/i.test(lower) &&
    !howQ;
  if (
    (vagueFix || vagueBlock) &&
    known.length &&
    !fields.length &&
    known.length <= 5
  ) {
    if (vagueFix) {
      const choices = [];
      const lines = [];
      for (const mid of known) {
        const v = h.get_vehicle({ mid });
        if (v.error) {
          lines.push(`- ${v.error}`);
          continue;
        }
        // what stops it: counted blocked fields with a value, counted items at N
        const blocks = (v.blockedFields ?? []).filter(
          (r) => r.counted && String(r.value ?? "").trim(),
        );
        const items = (v.maintenanceItems ?? []).filter(
          (r) => r.counted && /^n$/i.test(String(r.value).trim()),
        );
        if (!blocks.length && !items.length) {
          lines.push(
            `- **${mid}** (${v.type}) is ${v.status}${(v.reasons ?? []).length ? ` (${v.reasons.join(", ")} - a booking; change it on the Calendar)` : " - nothing to fix"}.`,
          );
          continue;
        }
        lines.push(
          `- **${mid}** (${v.type}) is ${v.status}: ${[...blocks.map((r) => `${r.field} = ${r.value}`), ...items.map((r) => `${r.item} is N`)].join(", ")}`,
        );
        for (const r of blocks) choices.push(`Clear ${r.field} on ${mid}`);
        for (const r of items) choices.push(`Set ${mid} ${r.item} Y`);
      }
      if (!choices.length) return reply(lines.join("\n"));
      return reply(
        `${lines.join("\n")}\n\nWhich should I change? Tap one (you still confirm it after).`,
        choices,
      );
    }
    const mid = known[0];
    return reply(
      `Block **${known.join(", ")}** with which field?`,
      known.length === 1
        ? [
            `Set ${mid} VOR STATUS X`,
            `Set ${mid} STANDBY Y`,
            `Set ${mid} WORKSHOP Y`,
            `Set ${mid} ICT Y`,
          ]
        : [
            `Set ${known.join(" ")} VOR STATUS X`,
            `Set ${known.join(" ")} STANDBY Y`,
            `Set ${known.join(" ")} WORKSHOP Y`,
          ],
    );
  }
  if (
    !howQ &&
    fields.length &&
    !known.length &&
    !unknownMids.length &&
    CHANGE.test(lower) &&
    !IGNORE.test(lower) &&
    !COUNT_AGAIN.test(lower) &&
    !wantsCriteria
  ) {
    const what = text
      .replace(/^\s*(please|pls|can you|could you)\s+/i, "")
      .trim();
    const example = /^(set|mark|make|change|update|put)\s+/i.test(what)
      ? what.replace(/^(\S+)\s+/, "$1 21714 ")
      : `${what} on 21714`;
    const choices = [];
    if (prev?.lastList?.mids?.length)
      choices.push(`${what} on those ${prev.lastList.mids.length} vehicles`);
    return reply(
      `On which vehicle${choices.length ? "s" : ""}? Add the MID, e.g. "${example}"${choices.length ? `, or use the ${prev.lastList.mids.length} vehicles from the last list` : ""}.` +
        (choices.length
          ? ""
          : "\nTo change many at once, use **Edit Blocked Vehicles** → tick the vehicles (mass block) or **Edit Maintenance Level**."),
      choices.length
        ? [...choices, `Which vehicles have ${fields[0].name}?`]
        : undefined,
    );
  }

  // ---- 1. a change: "set 21714 aircon N", "put 21717 on tasking XCA",
  //         "21714 tyres Y and MLC N", "set 21714 tyres N and clear VOR on 21718"
  const asks =
    /^\s*(why|what|how|is|does|which|when|who|show|list)\b/i.test(lower) &&
    !CHANGE.test(lower);
  const wantsChange =
    !asks &&
    fields.length > 0 &&
    (known.length > 0 || unknownMids.length > 0) &&
    (CHANGE.test(lower) ||
      fields.some((f) => valueAfter(text, f, fields) !== null));
  if (wantsChange) {
    if (!known.length)
      return reply(
        `I can't find vehicle ${unknownMids.join(", ")} among the vehicles you can see. Check the MID number.`,
      );
    // each part of the sentence keeps its own vehicles and values
    const midsIn = (t) =>
      known.filter((m) =>
        new RegExp(`(?<![A-Z0-9])${esc(m)}(?![A-Z0-9])`, "i").test(t),
      );
    const groups = [];
    let pending = [];
    let last = [];
    for (const clause of text
      .split(/\s*(?:,|;|\band\b|&|\bthen\b|\balso\b)\s*/i)
      .filter((c) => c.trim())) {
      const mids = midsIn(clause);
      const fs = findFields(clause);
      if (!fs.length) {
        pending.push(...mids);
        continue;
      }
      const use = mids.length
        ? [...pending, ...mids]
        : pending.length
          ? pending
          : last;
      pending = [];
      last = use;
      groups.push({ clause, fields: fs, mids: use });
    }
    if (pending.length && groups.length)
      groups[groups.length - 1].mids.push(...pending);
    if (groups.length && !groups[0].mids.length) groups[0].mids = known;

    const perMid = new Map(); // mid -> { blocks, maintenance }
    const problems = [];
    for (const g of groups) {
      for (const f of g.fields) {
        let value = valueAfter(g.clause, f, g.fields);
        const clearing =
          CLEAR.test(segmentFor(g.clause, f, g.fields)) ||
          (value !== null && /^(clear|blank|nil|none|-)$/i.test(value));
        const example = g.mids[0] ?? known[0];
        if (f.kind === "maintenance") {
          if (clearing) value = "";
          else if (value !== null && YES.test(value)) value = "Y";
          else if (value !== null && NO.test(value)) value = "N";
          else {
            problems.push(
              `${f.name} needs Y or N (e.g. "set ${example} ${f.name.toLowerCase()} N").`,
            );
            continue;
          }
        } else {
          if (clearing) value = "";
          else if (!value) value = f.name === "VOR STATUS" ? "X" : null;
          if (value === null) {
            problems.push(
              `What should ${f.name} say? (e.g. "put ${example} on ${f.name.toLowerCase()} XCA").`,
            );
            continue;
          }
        }
        for (const mid of g.mids) {
          const c = perMid.get(mid) ?? {};
          (c[f.kind === "maintenance" ? "maintenance" : "blocks"] ??= {})[
            f.name
          ] = value;
          perMid.set(mid, c);
        }
      }
    }
    if (!perMid.size)
      return reply(
        problems.join("\n") ||
          'Tell me the vehicle and the value, e.g. "set 21714 aircon N".',
      );
    const results = [...perMid].map(([mid, changes]) => ({
      mid,
      r: h.propose_vehicle_change({ mid, ...changes }),
    }));
    const ok = results.filter((x) => x.r.prepared);
    const failed = results.filter((x) => !x.r.prepared);
    const lines = [];
    if (ok.length)
      lines.push(
        `Here ${ok.length === 1 ? "is the change" : `are ${ok.length} changes`} - check and press **Confirm** to save.`,
      );
    for (const x of failed) lines.push(`- ${x.mid}: ${x.r.error}`);
    if (unknownMids.length)
      lines.push(`- Not found: ${unknownMids.join(", ")}`);
    if (problems.length) lines.push(...problems.map((p) => `- ${p}`));
    return reply(lines.join("\n"));
  }

  // ---- 1b. a question about the last list: "which of those are on tasking", "how many of them are down"
  if (scoped && known.length) {
    const st =
      /\b(unavailable|not available|down|u\/s|unserviceable|rosak|kaput|spoil(?:t|ed)?|cmi|broken)\b/i.test(
        lower,
      )
        ? "unavailable"
        : /\b(deployed|in use|out)\b/i.test(lower)
          ? "deployed"
          : /\b(available|serviceable|ready|free)\b/i.test(lower)
            ? "available"
            : undefined;
    const list = h.search_vehicles({
      mids: known,
      status: st,
      reason: fields[0]?.name,
      limit: 200,
    });
    const what = [
      st &&
        {
          unavailable: DEPLOY_LABELS.no,
          deployed: DEPLOY_LABELS.deployed,
          available: DEPLOY_LABELS.yes,
        }[st],
      fields[0] && `with ${fields[0].name}`,
    ]
      .filter(Boolean)
      .join(" ");
    if (/\bhow many\b/i.test(lower))
      return reply(
        `**${list.found}** of those ${known.length} vehicles${what ? ` are ${what}` : ""}.`,
      );
    return reply(
      listText(list, `of those ${known.length}${what ? `: ${what}` : ""}`),
    );
  }

  // ---- 2. one or a few vehicles: "21714", "why is 21714 unavailable"
  if (known.length && known.length <= 5) {
    return reply(
      known.map((mid) => vehicleText(h.get_vehicle({ mid }))).join("\n\n"),
    );
  }
  if (known.length > 5) {
    const list = h.search_vehicles({ mids: known, limit: 200 });
    return reply(listText(list, `${known.length} vehicles`));
  }
  if (unknownMids.length && !/\bhow (do|can|to)\b/.test(lower)) {
    return reply(
      `I can't find vehicle ${unknownMids.join(", ")} among the vehicles you can see.`,
    );
  }

  // ---- 3. data questions
  const typeHit = matchType(text, h);
  // a commander or Excel worksheet named in the question ("which vehicles does 3SG Rizq have")
  const RANKS =
    /^(pte|lcp|cpl|cfc|3sg|2sg|1sg|ssg|msg|3wo|2wo|1wo|mwo|swo|cwo|me[1-8]|2lt|lta|cpt|maj|ltc|col|mr|ms|mdm)$/i;
  const who =
    (h._names?.() ?? [])
      .filter((n) => n.length >= 3 && lower.includes(n.toLowerCase()))
      .sort((a, b) => b.length - a.length)[0] ??
    // just the name without the rank: "jungwoo's vehicles" -> "3SG Jungwoo" (only if it points at one person)
    (() => {
      const hits = (h._names?.() ?? []).filter((n) =>
        n
          .split(/[\s&,]+/)
          .some(
            (w) =>
              w.length >= 4 &&
              !RANKS.test(w) &&
              new RegExp(`(?<![a-z])${esc(w.toLowerCase())}(?![a-z])`).test(
                lower,
              ),
          ),
      );
      return hits.length === 1 ? hits[0] : undefined;
    })();
  const status =
    /\b(unavailable|not available|not ava|down|unserviceable|u\/s|broken|rosak|kaput|spoil(?:t|ed)?|cmi|out of action|can'?t (be )?(used|deploy)|cannot (be )?(used?|deploy))\b/i.test(
      lower,
    )
      ? "unavailable"
      : /\b(deployed|in use|out on)\b/i.test(lower)
        ? "deployed"
        : /\b(available|serviceable|ava|free|ready)\b/i.test(lower) &&
            !/\bnot\b/i.test(lower)
          ? "available"
          : null;
  const reasonField = fields[0]?.name;
  const isData =
    /\b(how many|count|number of|total|summary|overview|readiness|status|which|list|show|who|what'?s? (is )?(down|out)|give|get|find|search|display|tell me|all|any|every|those|vehicles? (on|with|that|in))\b/i.test(
      lower,
    ) ||
    // just naming a field or type: "overseas vehicles", "6 TON GS", "standby?"
    (fields.length > 0 && !CHANGE.test(lower)) ||
    (typeHitEarly(text, h) && text.split(/\s+/).length <= 6);

  // open / vague questions: a health check with priorities
  //   "how's the fleet", "what should I fix first", "any issues", "top problems", "sitrep", "why so many down"
  const openAsk =
    /\b(fix first|priorit|attention|focus|insights?|health ?check|sitrep|situation|what('?s| is) wrong|why (so many|are so many|is it so)|any (issues|problems)|top problems|problems|quick wins?|stale|not updated|report|brief(ing)?|what (should|do) i (do|fix|check|look at))\b/i.test(
      lower,
    ) ||
    /\bhow('?s| is| are)\s+(\S+\s+){0,3}(fleet|things|vehicles|everything|it going|readiness|doing)\b/i.test(
      lower,
    );
  const explicitRank =
    /\b(commanders?|worksheets?|sheets?|types?)\b/i.test(lower) &&
    /\b(most|least|rank|ranking|compare|comparison|breakdown|per|each)\b/i.test(
      lower,
    );
  // the full lists behind the health check
  if (
    /\b(list|show|which|all)\b/i.test(lower) &&
    /\bquick wins?\b/i.test(lower)
  ) {
    const r = h.fleet_insights({
      type: typeHit ?? undefined,
      commander: who ?? undefined,
      full: true,
    });
    if (r.error) return reply(r.error);
    if (!r.quickWins.found)
      return reply(
        "No quick wins right now - no vehicle is unavailable for just one reason.",
      );
    return reply(
      `**${r.quickWins.found}** vehicle(s) are ONE fix away from available:\n${r.quickWins.vehicles.map((x) => `- ${x}`).join("\n")}` +
        (r.quickWins.found > r.quickWins.vehicles.length
          ? `\n...and ${r.quickWins.found - r.quickWins.vehicles.length} more.`
          : "") +
        `\n\nTell me which to change (e.g. "set ${r.quickWins.vehicles[0].split(" ")[0]} ${/: (.+?) is /.exec(r.quickWins.vehicles[0])?.[1]?.toLowerCase() ?? "aircon"} Y") and I'll prepare it.`,
    );
  }
  if (
    /\b(not (been )?updated|stale|not checked|haven'?t (been )?(updated|checked))\b/i.test(
      lower,
    ) &&
    !/\bhow (do|can|to)\b/i.test(lower)
  ) {
    const r = h.fleet_insights({
      type: typeHit ?? undefined,
      commander: who ?? undefined,
      full: true,
    });
    if (r.error) return reply(r.error);
    const n = r.notUpdated14Days;
    if (!n.found)
      return reply("Every vehicle was updated in the last 14 days.");
    return reply(
      `**${n.found}** vehicle(s) not updated for 14+ days (oldest first):\n${n.oldest.map((x) => `- ${x}`).join("\n")}${n.found > n.oldest.length ? `\n...and ${n.found - n.oldest.length} more.` : ""}\n\nOpen one on **Edit Maintenance Level**, check it and save - that counts as updated.`,
    );
  }
  if (openAsk && !explicitRank && !/\bhow (do|can|to)\b/i.test(lower)) {
    return reply(
      ...insightsText(
        h.fleet_insights({
          type: typeHit ?? undefined,
          commander: who ?? undefined,
        }),
        typeHit,
        who,
      ),
    );
  }

  // rankings / comparisons: "which commander has the most unavailable", "compare types", "top problems"
  const groupWord =
    /\b(commanders?|worksheets?|sheets?|types?|reasons?|problems?|issues?)\b/i.exec(
      lower,
    )?.[1];
  if (
    groupWord &&
    /\b(most|least|top|worst|best|rank|ranking|compare|comparison|breakdown|by|per|each|analy[sz]e)\b/i.test(
      lower,
    ) &&
    !/\bhow (do|can|to)\b/i.test(lower)
  ) {
    const by = /commander/.test(groupWord)
      ? "commander"
      : /sheet/.test(groupWord)
        ? "worksheet"
        : /type/.test(groupWord)
          ? "type"
          : "reason";
    const a = h.analyse_fleet({
      group_by: by,
      type: typeHit ?? undefined,
      commander: who ?? undefined,
      status: by === "reason" ? "unavailable" : undefined,
    });
    if (a.error) return reply(a.error);
    const best = /\b(least|best)\b/i.test(lower);
    const groups = best
      ? [...a.groups].sort((x, y) => y.readinessPercent - x.readinessPercent)
      : a.groups;
    const lines = [
      `**By ${by}** (${a.date}, ${a.vehiclesCounted} vehicles) - ${best ? "best readiness first" : "most unavailable first"}:`,
    ];
    for (const g of groups.slice(0, 10)) {
      lines.push(
        by === "reason"
          ? `- **${g.reason}**: ${g.total} vehicles${g.notAvailableMids ? ` (e.g. ${g.notAvailableMids.split(" ").slice(0, 6).join(", ")})` : ""}`
          : `- **${g[by]}**: ${g.unavailable} unavailable of ${g.total}, readiness ${g.readinessPercent}%${g.topReasons !== "-" ? ` - ${g.topReasons}` : ""}`,
      );
    }
    if (groups.length > 10) lines.push(`...and ${groups.length - 10} more.`);
    return reply(lines.join("\n"));
  }

  if (
    (isData || who) &&
    (status || typeHit || reasonField || who) &&
    !/\bhow (do|can|to)\b/i.test(lower)
  ) {
    if (
      /\b(how many|count|number of|total|summary|overview|readiness)\b/i.test(
        lower,
      ) &&
      !reasonField &&
      !/\b(which|list|show)\b/i.test(lower)
    ) {
      return reply(
        summaryText(
          h.fleet_summary({
            type: typeHit ?? undefined,
            commander: who ?? undefined,
          }),
          typeHit,
          status,
          who,
        ),
      );
    }
    const list = h.search_vehicles({
      status: status ?? undefined,
      type: typeHit ?? undefined,
      reason: reasonField ?? undefined,
      commander: who ?? undefined,
      limit: 60,
    });
    const label = [
      typeHit,
      status &&
        {
          unavailable: DEPLOY_LABELS.no,
          deployed: DEPLOY_LABELS.deployed,
          available: DEPLOY_LABELS.yes,
        }[status],
      reasonField && `with ${reasonField}`,
      who && `of ${who}`,
    ]
      .filter(Boolean)
      .join(" ");
    return reply(listText(list, label || "vehicles"));
  }
  if (
    /\b(summary|overview|readiness|how many|how's the fleet|fleet status|status today|total)\b/i.test(
      lower,
    ) &&
    !/\bhow (do|can|to)\b/i.test(lower)
  ) {
    return reply(summaryText(h.fleet_summary({}), null, null));
  }
  if (
    /\b(bookings?|calendar|scheduled|booked)\b/i.test(lower) &&
    /\b(what|which|list|show|any|today|tomorrow|week)\b/i.test(lower) &&
    !/\bhow (do|can|to)\b/i.test(lower)
  ) {
    const b = h.list_bookings({ from: today });
    if (!b.bookings.length) return reply("No bookings from today on.");
    return reply(
      `Bookings from today (${today}):\n` +
        b.bookings
          .slice(0, 20)
          .map(
            (e) =>
              `- ${e.start}${e.end !== e.start ? ` to ${e.end}` : ""}: **${e.title}** (${e.kind}${e.tasking ? ` ${e.tasking}` : ""}) - ${e.vehicles.join(", ")}`,
          )
          .join("\n"),
    );
  }

  // ---- 4. how-to: the user guide (topic first, then the best-matching section)
  if (
    /\b(how|where|can i|can we|steps?|way to|help|guide|explain)\b/i.test(lower)
  ) {
    const topic = HOWTO.find(([re]) => re.test(lower));
    const sec = topic && SECTIONS.find((x) => x.title.startsWith(topic[1]));
    if (sec) return reply(`**${sec.title}**\n${sec.text}`);
  }
  const help = helpAnswer(text);
  if (help) return reply(help);

  // not sure what was meant: offer the closest readings as choices instead of giving up
  const guesses = [];
  if (typeHit)
    guesses.push(
      `Which ${typeHit} are unavailable?`,
      `How many ${typeHit} are available?`,
    );
  if (who)
    guesses.push(
      `How is ${who}'s fleet?`,
      `Which of ${who}'s vehicles are unavailable?`,
    );
  if (fields.length)
    guesses.push(
      `Which vehicles have ${fields[0].name}?`,
      `What does ${fields[0].name} mean?`,
    );
  if (/\bkey/i.test(lower)) guesses.push("Which keys are outstanding?");
  if (/\b(book|calendar|tomorrow|week)\b/i.test(lower))
    guesses.push("What bookings are coming up?");
  for (const g of [
    "How's the fleet?",
    "What should I fix first?",
    "Which vehicles are unavailable?",
    "How do I use this page?",
  ])
    guesses.push(g);
  return reply(
    `I'm not sure what you meant${understood.text !== question.trim() ? ` by "${question.trim()}"` : ""}. Did you mean one of these? (Or say it another way - e.g. "why is 21714 unavailable" or "set 21714 aircon N".)`,
    [...new Set(guesses)].slice(0, 4),
  );

  // choices: 2-4 full instructions the user can tap (vague requests)
  function reply(textOut, choices) {
    const notes = [...new Set([...NOTES, ...(tools.memo?.notes ?? [])])];
    return {
      reply: (notes.length ? `(I ${notes.join("; ")}.)\n\n` : "") + textOut,
      actions: tools.actions,
      ...(choices?.length >= 2 ? { choices: choices.slice(0, 4) } : {}),
    };
  }
}

// ---------------------------------------------------------------- dates in free text

const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const pad = (n) => String(n).padStart(2, "0");
const iso = (y, m, d) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 ? `${y}-${pad(m)}-${pad(d)}` : null;
};
const addDays = (isoDay, n) => {
  const [y, m, d] = isoDay.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
};

// dates in the order they're written (Singapore style: day before month)
export function findDates(text, today) {
  const [ty] = today.split("-").map(Number);
  const found = [];
  const re =
    /\b(today|tomorrow|tmr|tmrw|day after tomorrow|next\s+(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*|\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*(?:\s+\d{4})?)\b/gi;
  for (const m of text.matchAll(re)) {
    const t = m[1].toLowerCase();
    let d = null;
    if (t === "today") d = today;
    else if (t === "tomorrow" || t === "tmr" || t === "tmrw")
      d = addDays(today, 1);
    else if (t === "day after tomorrow") d = addDays(today, 2);
    else if (/^(next\s+)?(mon|tue|wed|thu|fri|sat|sun)/.test(t)) {
      const want = DAYS.indexOf(/(mon|tue|wed|thu|fri|sat|sun)/.exec(t)[1]);
      const [y, mo, da] = today.split("-").map(Number);
      const now = new Date(Date.UTC(y, mo - 1, da)).getUTCDay();
      let diff = (want - now + 7) % 7 || 7;
      if (t.startsWith("next") && diff < 7) diff += 0;
      d = addDays(today, diff);
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(t)) d = t;
    else if (/^\d{1,2}[/.-]\d{1,2}/.test(t)) {
      const [a, b, c] = t.split(/[/.-]/).map(Number);
      const year = c ? (c < 100 ? 2000 + c : c) : ty;
      d = iso(year, b, a);
      if (d && !c && d < today) d = iso(year + 1, b, a); // "5/1" in December = next January
    } else {
      const mm = /(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?/.exec(t);
      const month = MONTHS.indexOf(mm[2].slice(0, 3)) + 1;
      const year = mm[3] ? Number(mm[3]) : ty;
      d = iso(year, month, Number(mm[1]));
      if (d && !mm[3] && d < today) d = iso(year + 1, month, Number(mm[1]));
    }
    if (d) found.push(d);
  }
  return found;
}

// the piece of text that belongs to one field ("... aircon N and tyres Y")
function segmentFor(text, f, fields) {
  const i = fields.indexOf(f);
  const next = fields[i + 1];
  const start = i === 0 ? 0 : fields[i - 1].end;
  return text.slice(start, next ? next.index : text.length);
}

// the value written after a field name: "tasking XCA" -> "XCA", "aircon to N" -> "N"
function valueAfter(text, f, fields) {
  const i = fields.indexOf(f);
  const next = fields[i + 1];
  let raw = text.slice(f.end, next ? next.index : text.length);
  raw = raw
    .replace(/\b(and|&|also|then|plus)\s*$/i, "")
    .replace(/[,;.!?]+\s*$/, "")
    .replace(/\b(for|on|of)\s+(mid\s*)?[A-Z]{0,3}\d{3,7}[A-Z]?\b.*$/i, "")
    .replace(/\b(mid\s*)?\d{3,7}\b/gi, " ")
    .replace(
      /^\s*(field|item|status|value|level)?\s*(to|as|=|:|is|=>|->|with|for|be)?\s*/i,
      "",
    )
    .replace(/\b(please|pls|thanks|thank you)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  // text BEFORE the field: "mark 21714 N for aircon"
  if (!raw) {
    const before = text
      .slice(i === 0 ? 0 : fields[i - 1].end, f.index)
      .replace(/\b\d{3,7}\b/g, " ");
    const yn =
      /\b(y|n|yes|no|ok|not ok|faulty|serviceable|unserviceable)\s*(for|on)?\s*$/i.exec(
        before.trim(),
      );
    if (yn) return yn[1];
    return null;
  }
  if (/^(clear|blank|nil|none|-)$/i.test(raw)) return raw;
  return raw.toUpperCase().slice(0, 100);
}

function typeHitEarly(text, h) {
  return !!matchType(text, h);
}

// loose words for vehicle types -> a part of the type name
const TYPE_WORDS = [
  [/\b6\s*-?\s*(tons?|tonnes?|tonners?|t)\b/i, "6 TON"],
  [/\b5\s*-?\s*(tons?|tonnes?|tonners?|t)\b/i, "5 TON"],
  [/\b12\s*-?\s*(tons?|tonnes?|tonners?|t)\b/i, "12 TON"],
  [/\b(luvs?|agilis)\b/i, "AGILIS"],
  [/\bvamtacs?\b/i, "VAMTAC"],
  [/\b(ambulances?|amb)\b/i, "AMB"],
  [/\bcranes?\b/i, "CRANE"],
  [/\b(towers?|tow trucks?|recovery)\b/i, "TOWER"],
  [/\bstaff\s*cars?\b/i, "STAFF CAR"],
  [/\bgp\s*cars?\b/i, "GP CAR"],
  [/\b(g300s?|g\s*wagons?|mb)\b/i, "G300"],
  [/\bhimars\b/i, "HIMARS"],
];

function matchType(text, h) {
  const exact = matchExactType(text, h);
  if (exact) return exact;
  const all = Object.keys(h.fleet_summary({}).perType ?? {});
  for (const [re, part] of TYPE_WORDS) {
    if (re.test(text) && all.some((t) => t.includes(part))) return part;
  }
  // a typo in a distinctive type word: "vamtacc", "agillis", "himar"
  const typeWords = [
    ...new Set(all.flatMap((t) => t.match(/[A-Z]{6,}/g) ?? [])),
  ]
    .filter((w) => !["SYSTEM", "STORES"].includes(w))
    .map((w) => ({ key: w, value: w }));
  for (const w of text.match(/[a-z]{5,}/gi) ?? []) {
    const hit = closest(w, typeWords);
    if (hit) {
      if (!NOTES.includes(`read "${w}" as ${hit.value}`))
        NOTES.push(`read "${w}" as ${hit.value}`);
      return hit.value;
    }
  }
  return null;
}

function matchExactType(text, h) {
  const types = h._types
    ? h._types()
    : [
        ...new Set(
          h.search_vehicles({ limit: 200 }).vehicles.map((v) => v.type),
        ),
      ];
  const all = h.fleet_summary({}).perType
    ? Object.keys(h.fleet_summary({}).perType)
    : types;
  const lower = ` ${text.toLowerCase().replace(/[^a-z0-9()]+/g, " ")} `;
  return (
    all
      .sort((a, b) => b.length - a.length)
      .find((t) =>
        lower.includes(
          ` ${t
            .toLowerCase()
            .replace(/[^a-z0-9()]+/g, " ")
            .trim()} `,
        ),
      ) ?? null
  );
}

function summaryText(s, type, status, who) {
  const head = `${type ? `**${type}**` : who ? `**${who}**'s vehicles` : "Your fleet"} today (${s.date}): **${s.total}** vehicles`;
  const key =
    status &&
    Object.values(DEPLOY_LABELS).find(
      (l) => l.toLowerCase() === String(status).toLowerCase(),
    );
  const direct = key
    ? `**${s[key]}** ${type ?? (who ? `of ${who}'s vehicles` : "vehicles")} ${s[key] === 1 ? "is" : "are"} ${key} right now (out of ${s.total}).\n\n`
    : "";
  const lines = [
    direct + head,
    `- ${DEPLOY_LABELS.yes}: ${s[DEPLOY_LABELS.yes]}`,
    `- ${DEPLOY_LABELS.deployed}: ${s[DEPLOY_LABELS.deployed]}`,
    `- ${DEPLOY_LABELS.no}: ${s[DEPLOY_LABELS.no]}`,
    `- Readiness: ${s.readinessPercent}%`,
  ];
  if (s.topReasons.length)
    lines.push(
      "",
      `Most common reasons: ${s.topReasons
        .slice(0, 6)
        .map(([r, n]) => `${r} (${n})`)
        .join(", ")}`,
    );
  if (!type && s.total) {
    const types = Object.entries(s.perType).sort(
      (a, b) => b[1].unavailable - a[1].unavailable || a[0].localeCompare(b[0]),
    );
    if (types.length) {
      lines.push("", "By type (available / deployed / unavailable):");
      for (const [t, c] of types)
        lines.push(`- ${t}: ${c.available} / ${c.deployed} / ${c.unavailable}`);
    }
  }
  if (status)
    lines.push(
      "",
      `Ask "which ${type ?? ""} are ${status}" for the list.`.replace(
        /\s+/g,
        " ",
      ),
    );
  return lines.join("\n");
}

function listText(list, rawLabel) {
  const label = /^with\b/.test(rawLabel) ? `vehicles ${rawLabel}` : rawLabel;
  if (!list.found) return `No ${label} found.`;
  const lines = [
    `**${list.found}** ${label}${list.found > list.shown ? ` (first ${list.shown})` : ""}:`,
  ];
  for (const v of list.vehicles) {
    lines.push(
      `- **${v.mid}** ${v.type} - ${v.status}${v.reasons.length ? `: ${v.reasons.join(", ")}` : ""}`,
    );
  }
  if (list.found > list.shown)
    lines.push(
      `...and ${list.found - list.shown} more - add a type or reason to narrow it down.`,
    );
  return lines.join("\n");
}

function vehicleText(v) {
  if (v.error) return v.error;
  const lines = [
    `**${v.mid}** - ${v.type} - **${v.status}**`,
    `Commander: ${v.commander}${v.worksheet && v.worksheet !== v.commander ? ` (worksheet ${v.worksheet})` : ""}`,
  ];
  if (v.reasons.length) lines.push(`Why: ${v.reasons.join(", ")}`);
  const blocked = v.blockedFields.filter((f) => f.value);
  if (blocked.length)
    lines.push(
      `Blocked fields: ${blocked.map((f) => `${f.field}: ${f.value}${f.counted ? "" : " (ignored)"}`).join(", ")}`,
    );
  const ns = v.maintenanceItems.filter((i) => i.value === "N");
  if (ns.length)
    lines.push(
      `Items N: ${ns.map((i) => `${i.item}${i.counted ? "" : " (ignored)"}`).join(", ")}`,
    );
  if (v.remarks) lines.push(`Remarks: ${v.remarks}`);
  if (v.upcomingBookings.length)
    lines.push(
      `Bookings: ${v.upcomingBookings.map((b) => `${b.title} ${b.start}${b.end !== b.start ? `-${b.end}` : ""}`).join("; ")}`,
    );
  return lines.join("\n");
}

// ---------------------------------------------------------------- the health check ("how's the fleet", "what should I fix first")

function insightsText(r, type, who) {
  if (r.error) return [r.error];
  const scope = who
    ? `${who}'s ${type ? `${type} ` : ""}fleet`
    : type || "the fleet";
  const lines = [
    `**${r.readinessPercent}%** of ${scope} is ready today: **${r.available}** available, **${r.deployed}** deployed, **${r.unavailable}** unavailable (of ${r.vehicles}).`,
  ];
  const next = [];
  if (r.quickWins.found) {
    lines.push(
      `\n**Quick wins** - ${r.quickWins.found} vehicle(s) are ONE fix away from available:`,
    );
    lines.push(...r.quickWins.vehicles.slice(0, 6).map((x) => `- ${x}`));
    if (r.quickWins.found > 6)
      lines.push(`- ...and ${r.quickWins.found - 6} more.`);
    next.push("Fix the quick wins first");
  }
  if (r.biggestBlockers.length) {
    const b = r.biggestBlockers[0];
    lines.push(
      `\n**Biggest blocker:** ${b.reason} on **${b.vehicles}** vehicle(s) (e.g. ${b.examples.split(" ").slice(0, 4).join(", ")}).` +
        (r.biggestBlockers.length > 1
          ? ` Then ${r.biggestBlockers
              .slice(1, 3)
              .map((x) => `${x.reason} (${x.vehicles})`)
              .join(", ")}.`
          : "") +
        ` The top 3 reasons cover **${r.top3BlockersCoverPercent}%** of the unavailable vehicles.`,
    );
  }
  if (r.weakestCommanders?.length > 1)
    lines.push(
      `**Lowest readiness (commander):** ${r.weakestCommanders.map((x) => `${x.name} ${x.readinessPercent}%`).join(", ")}.`,
    );
  if (r.weakestTypes?.length > 1 && !type)
    lines.push(
      `**Lowest readiness (type):** ${r.weakestTypes.map((x) => `${x.name} ${x.readinessPercent}%`).join(", ")}.`,
    );
  const house = [];
  if (r.notUpdated14Days.found)
    house.push(
      `**${r.notUpdated14Days.found}** not updated for 14+ days (oldest: ${r.notUpdated14Days.oldest.slice(0, 3).join(", ")})`,
    );
  if (r.blankItems.vehicles)
    house.push(
      `**${r.blankItems.items}** blank Y/N item(s) on ${r.blankItems.vehicles} vehicle(s)`,
    );
  if (r.ict.endedCount)
    house.push(
      `**${r.ict.endedCount}** ICT already ended but still set (${r.ict.endedButStillSet.slice(0, 4).join(", ")}) - clear them`,
    );
  if (r.ict.endingIn3Days.length)
    house.push(
      `ICT ending in 3 days: ${r.ict.endingIn3Days.slice(0, 3).join(", ")}`,
    );
  if (r.outstandingKeys?.found)
    house.push(
      `**${r.outstandingKeys.found}** key(s) outstanding on Key Press`,
    );
  if (r.bookingsNext7Days.found)
    house.push(
      `${r.bookingsNext7Days.found} booking(s) start in the next 7 days (next: ${r.bookingsNext7Days.next[0]})`,
    );
  if (house.length)
    lines.push(`\n**Also needs attention:**`, ...house.map((x) => `- ${x}`));
  if (!r.unavailable && !house.length)
    lines.push("\nNothing needs attention - nice work.");
  const choices = [];
  if (r.quickWins.found) choices.push("List all the quick wins");
  if (r.biggestBlockers.length)
    choices.push(
      `Which vehicles have ${r.biggestBlockers[0].reason.replace(/ \(N\)$/, "")}?`,
    );
  if (r.notUpdated14Days.found)
    choices.push("Which vehicles were not updated for 14 days?");
  if (r.weakestCommanders?.length > 1) choices.push("Compare commanders");
  return [lines.join("\n"), choices];
}
