import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { api, nodeStore } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { DEFAULT_VEHICLE_TYPES } from "../../shared/config.js";
import { deployability } from "../../shared/deployability.js";
import { eventsByVehicleOn, isoDate } from "../../shared/schedule.js";
import { applyCriteria } from "../../shared/criteria.js";

const EMPTY_KEYS = {
  enabled: false,
  presses: [],
  state: {},
  history: [],
  check: null,
};

// Holds the vehicles this account can see (all of them for an administrator)
// and, for an administrator, the list of accounts. Every change goes to the
// server first, then the list here is updated with what the server saved.
const VehiclesContext = createContext(null);

export function VehiclesProvider({ children }) {
  const { user } = useAuth();
  const [vehicles, setVehicles] = useState([]);
  const [users, setUsers] = useState([]);
  const [disregards, setDisregards] = useState({}); // { "VAMTAC (CEREMONY)": ["CANOPY", ...] }
  const [disregardsUpdated, setDisregardsUpdated] = useState({}); // { type: { at, by } }
  const [events, setEvents] = useState([]); // calendar bookings
  const [criteria, setCriteria] = useState([]); // [{ name, category }] - see shared/criteria.js
  const [valueMeanings, setValueMeanings] = useState({}); // { "GOOD": "Y", "X": "" } - see shared/values.js
  const [today, setToday] = useState(() => isoDate());
  // key press (EKMS): { presses, state: { mid: { state, category, reason, at, by } }, history, check }
  const [keys, setKeys] = useState(EMPTY_KEYS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Only the newest reload may update the page: an older one that answers
  // late is ignored, and "loading" always ends with the newest one.
  const latest = useRef(0);
  // which account + node the load in flight is for: a soft reload is skipped only
  // when the SAME data is already on its way (after a login or a node switch a
  // load for the old account / node must not stand in for the new one)
  const inFlight = useRef(null);
  const lastLoaded = useRef(0); // when the data last arrived
  const lastHash = useRef(""); // the server's fingerprint of what the page has ("key|hash")
  const retries = useRef(0);
  const refreshRef = useRef(null);
  const [slow, setSlow] = useState(false); // loading for more than a few seconds

  // { soft: true } = only if this data isn't already loading (page opened, first load)
  // { quiet: true } = in the background: no loading bars, keep the old data on errors
  const refresh = useCallback(
    async ({ soft = false, quiet = false } = {}) => {
      if (!user) return;
      const key = `${user.id}:${nodeStore.get() ?? ""}`;
      if ((soft || quiet) && inFlight.current === key) return;
      const mine = ++latest.current;
      inFlight.current = key;
      if (!quiet) {
        setLoading(true);
        setError("");
      }
      const slowTimer = quiet
        ? null
        : setTimeout(() => mine === latest.current && setSlow(true), 5000);
      try {
        // one request for everything (see /api/bootstrap)
        // a background check sends what the page already has: the server then
        // answers { unchanged: true } (a few bytes) when nothing is new
        const [haveKey, haveHash] = lastHash.current.split("|");
        const since =
          quiet && haveKey === key && haveHash
            ? `?since=${encodeURIComponent(haveHash)}`
            : "";
        const all = await api(`/bootstrap${since}`);
        if (mine !== latest.current) return;
        lastLoaded.current = Date.now();
        retries.current = 0;
        setError("");
        if (all.unchanged) return; // nothing changed: leave the page alone
        lastHash.current = `${key}|${all.hash ?? ""}`;
        // the criteria list decides which fields every page shows and counts,
        // so it is applied before the vehicles are shown
        applyCriteria(all.criteria);
        setCriteria(all.criteria ?? []);
        setValueMeanings(all.valueMeanings ?? {});
        setEvents(all.events);
        setVehicles(all.vehicles);
        setUsers(all.users);
        setDisregards(all.disregards);
        setDisregardsUpdated(all.updated ?? {});
        setKeys(all.keys ?? EMPTY_KEYS);
      } catch (err) {
        if (mine !== latest.current) return;
        if (err.status === 401) return; // logged out: nothing to retry
        if (!quiet) setError(err.message);
        // a slow start or a dropped connection usually works a moment later: try again by itself
        if (retries.current < 3) {
          retries.current += 1;
          setTimeout(
            () =>
              refreshRef.current?.({
                soft: true,
                quiet: lastLoaded.current > 0,
              }),
            1500 * retries.current,
          );
        }
      } finally {
        clearTimeout(slowTimer);
        if (mine === latest.current) {
          // always: a background check that replaced a normal load ends its loading bars too
          setLoading(false);
          setSlow(false);
          inFlight.current = null;
        }
      }
    },
    [user],
  );
  refreshRef.current = refresh;

  useEffect(() => {
    if (user) refresh({ soft: true });
    else {
      lastHash.current = "";
      lastLoaded.current = 0;
      setVehicles([]);
      setUsers([]);
      setEvents([]);
      setKeys(EMPTY_KEYS);
    }
  }, [user, refresh]);

  // Keep the data fresh without pressing refresh: when the tab comes back into
  // view, the window gets focus or the connection returns, and every 20 seconds
  // while the page is open. Only changes re-draw the page.
  useEffect(() => {
    if (!user) return undefined;
    const tick = (force) => {
      if (document.visibilityState !== "visible") return;
      if (force === true || Date.now() - lastLoaded.current > 18000)
        refreshRef.current?.({ quiet: lastLoaded.current > 0, soft: true });
    };
    const onShow = () => tick(Date.now() - lastLoaded.current > 5000);
    const id = setInterval(tick, 20000);
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    window.addEventListener("online", onShow);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
      window.removeEventListener("online", onShow);
    };
  }, [user]);

  // a new day starts bookings / ends them: check the date every minute
  useEffect(() => {
    const id = setInterval(
      () => setToday((d) => (d === isoDate() ? d : isoDate())),
      60000,
    );
    return () => clearInterval(id);
  }, []);

  const upsert = useCallback((vehicle) => {
    setVehicles((list) => {
      const index = list.findIndex((v) => v.id === vehicle.id);
      if (index < 0) return [...list, vehicle];
      const copy = [...list];
      copy[index] = vehicle;
      return copy;
    });
  }, []);

  // CRUD - each one throws an ApiError with a readable message if it fails
  const createVehicle = useCallback(
    async (input) => {
      const { vehicle } = await api("/vehicles", {
        method: "POST",
        body: input,
      });
      upsert(vehicle);
      return vehicle;
    },
    [upsert],
  );

  // Something may need to ask before a vehicle change is saved (the key press
  // asks whether the key was booked in / out). guard(before, patch) answers
  // null (just save), "cancel" (don't save) or { after(saved) } (save, then this).
  const saveGuard = useRef(null);
  const setSaveGuard = useCallback((fn) => (saveGuard.current = fn), []);
  const vehiclesRef = useRef(vehicles);
  vehiclesRef.current = vehicles;

  const updateVehicle = useCallback(
    async (id, patch) => {
      const before = vehiclesRef.current.find((v) => v.id === id);
      const decision =
        saveGuard.current && before
          ? await saveGuard.current(before, patch)
          : null;
      if (decision === "cancel") {
        const err = new Error("Not saved - cancelled.");
        err.cancelled = true;
        throw err;
      }
      const { vehicle } = await api(`/vehicles/${id}`, {
        method: "PATCH",
        body: patch,
      });
      upsert(vehicle);
      if (decision?.after) await decision.after(vehicle);
      return vehicle;
    },
    [upsert],
  );

  // Block / clear the same fields on several vehicles in one go (Edit Blocked,
  // ticked vehicles). The key press may ask ONCE about all their keys first -
  // see bulkGuard (null | "cancel" | { after(savedVehicles) }).
  const bulkGuard = useRef(null);
  const setBulkGuard = useCallback((fn) => (bulkGuard.current = fn), []);
  const blockVehicles = useCallback(
    async (ids, blocks) => {
      const befores = ids
        .map((id) => vehiclesRef.current.find((v) => v.id === id))
        .filter(Boolean);
      const decision = bulkGuard.current
        ? await bulkGuard.current(befores, { blocks })
        : null;
      if (decision === "cancel") {
        const err = new Error("Not saved - cancelled.");
        err.cancelled = true;
        throw err;
      }
      const { vehicles: saved } = await api("/vehicles/blocks", {
        method: "POST",
        body: { ids, blocks },
      });
      saved.forEach(upsert);
      if (decision?.after) await decision.after(saved);
      return saved;
    },
    [upsert],
  );

  // ---- key press
  const keyCall = useCallback(async (path, body, method = "POST") => {
    const result = await api(path, { method, body });
    await refreshRef.current?.({ quiet: true });
    return result;
  }, []);
  const moveKey = useCallback((body) => keyCall("/keys/move", body), [keyCall]);
  const confirmKeys = useCallback(
    (items, note) => keyCall("/keys/confirm", { items, note }),
    [keyCall],
  );
  const checkKeys = useCallback(
    (outstanding, note) => keyCall("/keys/check", { outstanding, note }),
    [keyCall],
  );
  const editKeySlot = useCallback(
    (body) => keyCall("/keys/slot", body, "PUT"),
    [keyCall],
  );
  const setKeyPressEnabled = useCallback(
    (enabled) => keyCall("/keys/enabled", { enabled }, "PUT"),
    [keyCall],
  );

  const deleteVehicle = useCallback(async (id) => {
    await api(`/vehicles/${id}`, { method: "DELETE" });
    setVehicles((list) => list.filter((v) => v.id !== id));
  }, []);

  // Bulk actions on several vehicles; both reload the list afterwards
  const assignVehicles = useCallback(
    async (ids, ownerId) => {
      const result = await api("/vehicles/assign", {
        method: "POST",
        body: { ids, ownerId },
      });
      await refresh();
      return result;
    },
    [refresh],
  );

  const deleteVehicles = useCallback(
    async (ids) => {
      const result = await api("/vehicles/delete", {
        method: "POST",
        body: { ids },
      });
      await refresh();
      return result;
    },
    [refresh],
  );

  const importVehicles = useCallback(
    async (payload) => {
      const result = await api("/vehicles/import", {
        method: "POST",
        body: payload,
      });
      await refresh();
      return result;
    },
    [refresh],
  );

  // Change which fields are ignored for one vehicle type (any account)
  const saveDisregards = useCallback(async (type, ignored) => {
    const data = await api("/disregards", {
      method: "PUT",
      body: { type, ignored },
    });
    setDisregards(data.disregards);
    setDisregardsUpdated(data.updated ?? {});
  }, []);

  // Show an account straight away after it's added or changed (Accounts page),
  // before the full reload comes back
  const upsertUser = useCallback((u) => {
    if (!u?.id) return;
    setUsers((list) =>
      list.some((x) => x.id === u.id)
        ? list.map((x) => (x.id === u.id ? { ...x, ...u } : x))
        : [...list, u],
    );
  }, []);

  // Add / reclassify / remove criteria (Admin). changes: { set?, remove?, reset? }
  // Everything is reloaded afterwards, because every page counts the criteria.
  const saveCriteria = useCallback(
    async (changes) => {
      const data = await api("/criteria", { method: "PUT", body: changes });
      applyCriteria(data.criteria);
      setCriteria(data.criteria);
      if (data.valueMeanings) setValueMeanings(data.valueMeanings);
      await refresh();
      return data;
    },
    [refresh],
  );

  // Calendar bookings - each one throws an ApiError with a readable message
  // a new booking (an indent) may also need to ask first - see saveGuard
  const eventGuard = useRef(null);
  const setEventGuard = useCallback((fn) => (eventGuard.current = fn), []);
  const createEvent = useCallback(async (input) => {
    const decision = eventGuard.current
      ? await eventGuard.current(input)
      : null;
    if (decision === "cancel") {
      const err = new Error("Not saved - cancelled.");
      err.cancelled = true;
      throw err;
    }
    const { event } = await api("/events", { method: "POST", body: input });
    setEvents((list) => [...list, event]);
    if (decision?.after) await decision.after(event);
    return event;
  }, []);
  const updateEvent = useCallback(async (id, patch) => {
    const { event } = await api(`/events/${id}`, {
      method: "PATCH",
      body: patch,
    });
    setEvents((list) => list.map((e) => (e.id === id ? event : e)));
    return event;
  }, []);
  const deleteEvent = useCallback(async (id) => {
    await api(`/events/${id}`, { method: "DELETE" });
    setEvents((list) => list.filter((e) => e.id !== id));
  }, []);

  // bookings that are on today, per vehicle
  const todayEvents = useMemo(
    () => eventsByVehicleOn(events, today),
    [events, today],
  );

  // AVAILABLE / DEPLOYED / UNAVAILABLE for every vehicle (today, including
  // today's calendar bookings), worked out once per change
  const deployMap = useMemo(
    () =>
      new Map(
        vehicles.map((v) => [
          v.id,
          deployability(v, disregards, todayEvents.get(v.id) ?? [], today),
        ]),
      ),
    // criteria: the lists deployability() reads change with it
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vehicles, disregards, todayEvents, criteria, today],
  );
  const deployOf = useCallback(
    (vehicle) =>
      deployMap.get(vehicle.id) ??
      deployability(
        vehicle,
        disregards,
        todayEvents.get(vehicle.id) ?? [],
        today,
      ),
    [deployMap, disregards, todayEvents, today],
  );
  // the same, for a vehicle as it WOULD be (not cached - e.g. before a change is saved)
  const deployPreview = useCallback(
    (vehicle) =>
      deployability(
        vehicle,
        disregards,
        todayEvents.get(vehicle.id) ?? [],
        today,
      ),
    [disregards, todayEvents, today],
  );

  // suggested types = the defaults + every type already in use
  const vehicleTypes = useMemo(
    () =>
      [
        ...new Set([...DEFAULT_VEHICLE_TYPES, ...vehicles.map((v) => v.type)]),
      ].sort((a, b) => a.localeCompare(b)),
    [vehicles],
  );

  const value = useMemo(
    () => ({
      vehicles,
      users,
      upsertUser,
      vehicleTypes,
      disregards,
      disregardsUpdated,
      saveDisregards,
      criteria,
      valueMeanings,
      saveCriteria,
      deployOf,
      events,
      today,
      createEvent,
      updateEvent,
      deleteEvent,
      loading,
      slow,
      error,
      refresh,
      createVehicle,
      updateVehicle,
      deleteVehicle,
      importVehicles,
      assignVehicles,
      deleteVehicles,
      keys,
      moveKey,
      confirmKeys,
      checkKeys,
      editKeySlot,
      setKeyPressEnabled,
      setSaveGuard,
      setBulkGuard,
      blockVehicles,
      setEventGuard,
      deployPreview,
    }),
    [
      setBulkGuard,
      blockVehicles,
      setKeyPressEnabled,
      setEventGuard,
      keys,
      moveKey,
      confirmKeys,
      checkKeys,
      editKeySlot,
      setSaveGuard,
      deployPreview,
      vehicles,
      users,
      upsertUser,
      vehicleTypes,
      disregards,
      disregardsUpdated,
      saveDisregards,
      criteria,
      saveCriteria,
      valueMeanings,
      deployOf,
      events,
      today,
      createEvent,
      updateEvent,
      deleteEvent,
      loading,
      slow,
      error,
      refresh,
      createVehicle,
      updateVehicle,
      deleteVehicle,
      importVehicles,
      assignVehicles,
      deleteVehicles,
    ],
  );

  return (
    <VehiclesContext.Provider value={value}>
      {children}
    </VehiclesContext.Provider>
  );
}

export const useVehicles = () => useContext(VehiclesContext);
