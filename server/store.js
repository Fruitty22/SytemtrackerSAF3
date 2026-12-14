// Where the database is kept.
//
//   - On Vercel (or anywhere SUPABASE_URL is set): a free Supabase Postgres
//     database. The whole fleet database is one JSON document in the table
//     `fleet_store` (see supabase/schema.sql).
//   - On your own computer (`npm run dev` / `npm start`) without SUPABASE_URL:
//     the JSON file server/data/db.json, like before.
//
// Both work the same way:
//   load()                -> { data, version }   a fresh copy you may change
//   save(data, version)   -> true, or false if someone else saved first
//                            (then the request is simply run again on the new data)
//   saveSnapshot(name, data) / loadSnapshot(name)   a copy kept before each import,
//                            so an import can be undone
//   forNode(key)          -> the same kind of store for another node (shared/nodes.js).
//                            KTN (the main node) is "main" / db.json, so the data
//                            from before nodes existed stays where it was; other
//                            nodes are "node:<key>" / db-<key>.json.
//
// "version" goes up by one on every save. Two people saving at the same moment
// can't overwrite each other: the second save sees the version has moved on.
import fs from "node:fs";
import path from "node:path";
import { MAIN_NODE } from "../shared/nodes.js";

export const emptyDb = () => ({
  version: 1,
  users: [],
  sessions: [],
  vehicles: [],
  sheets: [],
  events: [],
  criteria: [],
  deletedAccounts: [],
});

const clone = (x) => structuredClone(x);

export function createStore() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (url && key) return supabaseStore({ url, key });
  if (url && !key)
    return brokenStore(
      "SUPABASE_URL is set but SUPABASE_SERVICE_ROLE_KEY is missing.",
    );
  if (process.env.VERCEL) {
    return brokenStore(
      "No database is connected. In Vercel add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY " +
        "(Project -> Settings -> Environment Variables), then redeploy. See DEPLOY.md.",
    );
  }
  return fileStore(
    process.env.FLEET_DB || path.resolve(process.cwd(), "server/data/db.json"),
  );
}

function brokenStore(message) {
  const fail = async () => {
    const err = new Error(message);
    err.status = 503;
    err.expose = true;
    throw err;
  };
  const self = {
    kind: "none",
    load: fail,
    save: fail,
    saveSnapshot: fail,
    loadSnapshot: fail,
  };
  self.forNode = () => self;
  return self;
}

// ---------------------------------------------------------------- local file

// one store per file, so every node (and every request) shares the same copy
const fileStores = new Map();

export function fileStore(file, options = {}) {
  const abs = path.resolve(file);
  if (!fileStores.has(abs)) fileStores.set(abs, makeFileStore(abs, options));
  return fileStores.get(abs);
}

// mainFile: the main (KTN) file; other nodes sit next to it as <name>-<node>.json
function makeFileStore(file, { node = MAIN_NODE, mainFile = file } = {}) {
  const dir = path.dirname(file);
  const base = path.basename(file, ".json");
  let current = null; // { data, version }

  function open() {
    if (current) return current;
    fs.mkdirSync(dir, { recursive: true });
    let data = emptyDb();
    if (fs.existsSync(file)) {
      const text = fs.readFileSync(file, "utf8");
      try {
        data = { ...emptyDb(), ...JSON.parse(text) };
      } catch (err) {
        throw new Error(
          `The database file ${file} is not valid JSON (${err.message}). ` +
            "Fix it, or restore it from db.backup.json in the same folder.",
        );
      }
      // keep a copy of the database as it was when the server started
      fs.writeFileSync(path.join(dir, `${base}.backup.json`), text);
    }
    // older versions kept deleted accounts in their own file
    const oldDeleted = path.join(dir, "deleted-accounts.json");
    if (node === MAIN_NODE && fs.existsSync(oldDeleted)) {
      try {
        const list = JSON.parse(fs.readFileSync(oldDeleted, "utf8"));
        if (Array.isArray(list) && list.length && !data.deletedAccounts?.length)
          data.deletedAccounts = list;
      } catch {
        /* ignore a broken old archive */
      }
    }
    current = { data, version: 0 };
    write(data);
    return current;
  }

  function write(data) {
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
  }

  const prefix = node === MAIN_NODE ? "" : `${node}-`;
  const snapFile = (name) =>
    path.join(
      dir,
      `snapshot-${prefix}${name.replace(/[^a-z0-9-]/gi, "")}.json`,
    );

  const self = {
    kind: "file",
    node,
    file,
    forNode(key) {
      if (key === node) return self;
      if (key === MAIN_NODE) return fileStore(mainFile);
      const mainBase = path.basename(mainFile, ".json");
      return fileStore(
        path.join(path.dirname(mainFile), `${mainBase}-${key}.json`),
        { node: key, mainFile },
      );
    },
    async load() {
      const c = open();
      return { data: clone(c.data), version: c.version };
    },
    async save(data, version) {
      const c = open();
      if (version !== c.version) return false;
      write(data);
      current = { data: clone(data), version: c.version + 1 };
      return true;
    },
    async saveSnapshot(name, data) {
      fs.writeFileSync(
        snapFile(name),
        JSON.stringify({ savedAt: new Date().toISOString(), data }),
      );
    },
    async loadSnapshot(name) {
      if (!fs.existsSync(snapFile(name))) return null;
      return JSON.parse(fs.readFileSync(snapFile(name), "utf8"));
    },
  };
  return self;
}

// ---------------------------------------------------------------- Supabase

// " https://abc.supabase.co/rest/v1/ " -> "https://abc.supabase.co"
export function cleanSupabaseUrl(value) {
  const text = String(value ?? "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim();
  try {
    const u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    return `${u.protocol}//${u.host}`;
  } catch {
    return text.replace(/\/+$/, "");
  }
}

// Talks to Supabase's REST API with plain fetch(), so there is nothing extra to
// install. The service-role key stays on the server; the browser never sees it.
export function supabaseStore({
  url,
  key,
  table = "fleet_store",
  fetchImpl = globalThis.fetch,
  node = MAIN_NODE,
}) {
  // KTN keeps the original row "main"; other nodes are "node:<key>"
  const rowId = node === MAIN_NODE ? "main" : `node:${node}`;
  const snapId = (name) =>
    node === MAIN_NODE ? `snapshot:${name}` : `snapshot:${node}:${name}`;
  const others = new Map();
  // Accept the URL however it was copied: "https://x.supabase.co",
  // ".../rest/v1/", with spaces or quotes around it - only the site part is used
  const site = cleanSupabaseUrl(url);
  const base = `${site}/rest/v1/${table}`;
  const headers = {
    apikey: key,
    // legacy service_role keys are JWTs and also go in Authorization;
    // the newer "sb_secret_..." keys only go in the apikey header
    ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}),
    "Content-Type": "application/json",
  };
  let cache = null; // { data, version } - reused while nobody else has saved

  async function call(method, query, body, prefer) {
    let res;
    // Supabase normally answers in well under a second; a call that hangs is
    // given up after a while (a read is tried once more) rather than leaving
    // the page waiting
    const attempt = () =>
      fetchImpl(`${base}?${query}`, {
        method,
        headers: prefer ? { ...headers, Prefer: prefer } : headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(method === "GET" ? 8000 : 15000),
      });
    try {
      try {
        res = await attempt();
      } catch (first) {
        if (method !== "GET") throw first;
        res = await attempt();
      }
    } catch (cause) {
      console.error("[fleet-db] could not reach Supabase:", cause.message);
      const err = new Error(
        `Database error: can't reach ${url} - check SUPABASE_URL (it should look like https://abcdefgh.supabase.co).`,
      );
      err.status = 503;
      err.expose = true;
      throw err;
    }
    const text = await res.text();
    if (!res.ok) {
      const hint =
        /relation .* does not exist|Could not find the table|PGRST205|42P01/i.test(
          text,
        )
          ? ` The table "${table}" doesn't exist yet: run supabase/schema.sql in the Supabase SQL editor.`
          : /PGRST125|Invalid path/i.test(text)
            ? ` Check SUPABASE_URL in Vercel: it should be just https://abcdefgh.supabase.co (now: ${site}).`
            : /permission denied|42501/i.test(text)
              ? ` In the Supabase SQL editor run: grant all on public.${table} to service_role;`
              : res.status === 401 || /invalid api key|jwt/i.test(text)
                ? " The key is wrong: use the secret / service_role key in SUPABASE_SERVICE_ROLE_KEY, then redeploy."
                : "";
      // Supabase's own reason, e.g. "permission denied for table fleet_store"
      let reason = "";
      try {
        const body = JSON.parse(text);
        reason = [body.code, body.message || body.msg || body.error, body.hint]
          .filter(Boolean)
          .join(" - ");
      } catch {
        reason = text.slice(0, 200);
      }
      console.error(`[fleet-db] ${method} ${res.status}: ${reason}`);
      const err = new Error(
        `Database error (${res.status}${reason ? `: ${reason.slice(0, 200)}` : ""}).${hint}`,
      );
      err.status = 503;
      err.expose = true;
      throw err;
    }
    return text ? JSON.parse(text) : null;
  }

  const MAIN = `id=eq.${encodeURIComponent(rowId)}`;

  const self = {
    kind: "supabase",
    node,
    forNode(nodeKey) {
      if (nodeKey === node) return self;
      if (!others.has(nodeKey))
        others.set(
          nodeKey,
          supabaseStore({ url, key, table, fetchImpl, node: nodeKey }),
        );
      return others.get(nodeKey);
    },
    async load() {
      // nothing read yet on this server: read everything in one go
      if (!cache) {
        const full = await call("GET", `${MAIN}&select=version,data`);
        if (full.length) {
          cache = {
            data: { ...emptyDb(), ...(full[0].data ?? {}) },
            version: Number(full[0].version),
          };
          return { data: clone(cache.data), version: cache.version };
        }
      }
      // read before: a tiny request first - has anything changed since then?
      const rows = await call("GET", `${MAIN}&select=version`);
      if (!rows.length) {
        await call(
          "POST",
          "on_conflict=id",
          { id: rowId, version: 0, data: emptyDb() },
          "resolution=ignore-duplicates,return=minimal",
        );
        cache = { data: emptyDb(), version: 0 };
        return { data: emptyDb(), version: 0 };
      }
      const version = Number(rows[0].version);
      if (!cache || cache.version !== version) {
        const full = await call("GET", `${MAIN}&select=version,data`);
        cache = {
          data: { ...emptyDb(), ...(full[0]?.data ?? {}) },
          version: Number(full[0]?.version ?? version),
        };
      }
      return { data: clone(cache.data), version: cache.version };
    },
    async save(data, version) {
      const rows = await call(
        "PATCH",
        `${MAIN}&version=eq.${version}&select=version`,
        { data, version: version + 1, updated_at: new Date().toISOString() },
        "return=representation",
      );
      if (!rows?.length) {
        cache = null;
        return false; // someone else saved first
      }
      cache = { data: clone(data), version: version + 1 };
      return true;
    },
    async saveSnapshot(name, data) {
      await call(
        "POST",
        "on_conflict=id",
        {
          id: snapId(name),
          version: 0,
          data: { savedAt: new Date().toISOString(), data },
          updated_at: new Date().toISOString(),
        },
        "resolution=merge-duplicates,return=minimal",
      );
    },
    async loadSnapshot(name) {
      const rows = await call(
        "GET",
        `id=eq.${encodeURIComponent(snapId(name))}&select=data`,
      );
      return rows?.[0]?.data ?? null;
    },
  };
  return self;
}
