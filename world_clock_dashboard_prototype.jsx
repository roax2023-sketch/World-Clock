import React, { useEffect, useMemo, useState } from "react";
import { Moon, Sun, Plus, Trash2, Pencil, ArrowUp, ArrowDown, Copy, Globe2, Clock3, Folder, Share2 } from "lucide-react";

const STORAGE_KEY = "world-clock-dashboard-v1";
const PREFS_KEY = "world-clock-dashboard-prefs-v1";

const FALLBACK_TIMEZONES = [
  "Asia/Tokyo",
  "Asia/Dhaka",
  "Asia/Shanghai",
  "Asia/Hong_Kong",
  "Asia/Singapore",
  "Asia/Dubai",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "America/Sao_Paulo",
  "Australia/Sydney",
  "Pacific/Auckland",
  "Africa/Cairo",
  "Africa/Johannesburg",
];

const CITY_TO_COUNTRY = {
  Tokyo: "Japan",
  Dhaka: "Bangladesh",
  Shanghai: "China",
  Hong_Kong: "Hong Kong",
  Singapore: "Singapore",
  Dubai: "UAE",
  London: "United Kingdom",
  Paris: "France",
  Berlin: "Germany",
  Rome: "Italy",
  Madrid: "Spain",
  Lisbon: "Portugal",
  New_York: "USA",
  Chicago: "USA",
  Denver: "USA",
  Los_Angeles: "USA",
  Toronto: "Canada",
  Vancouver: "Canada",
  Sao_Paulo: "Brazil",
  Sydney: "Australia",
  Melbourne: "Australia",
  Auckland: "New Zealand",
  Cairo: "Egypt",
  Johannesburg: "South Africa",
  Kolkata: "India",
  Karachi: "Pakistan",
  Bangkok: "Thailand",
  Seoul: "South Korea",
  Manila: "Philippines",
  Jakarta: "Indonesia",
  Nairobi: "Kenya",
  Istanbul: "Turkey",
  Moscow: "Russia",
  Honolulu: "USA",
  Mexico_City: "Mexico",
  Buenos_Aires: "Argentina",
  Riyadh: "Saudi Arabia",
  Doha: "Qatar",
  Muscat: "Oman",
  Kathmandu: "Nepal",
  Colombo: "Sri Lanka",
};

function getSupportedTimezones() {
  try {
    if (typeof Intl.supportedValuesOf === "function") {
      const list = Intl.supportedValuesOf("timeZone");
      if (Array.isArray(list) && list.length) return list;
    }
  } catch {}
  return FALLBACK_TIMEZONES;
}

function isValidTimeZone(tz) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function cityFromTimezone(tz) {
  const parts = tz.split("/");
  const raw = parts[parts.length - 1] || tz;
  return raw.replace(/_/g, " ");
}

function rawCityKey(tz) {
  const parts = tz.split("/");
  return parts[parts.length - 1] || tz;
}

function countryFromTimezone(tz) {
  const cityKey = rawCityKey(tz);
  if (CITY_TO_COUNTRY[cityKey]) return CITY_TO_COUNTRY[cityKey];
  const region = tz.split("/")[0] || "Other";
  if (region === "America") return "Americas";
  if (region === "Europe") return "Europe";
  if (region === "Asia") return "Asia";
  if (region === "Africa") return "Africa";
  if (region === "Australia") return "Australia";
  if (region === "Pacific") return "Pacific";
  return "Unknown";
}

function getOffsetLabel(date, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "shortOffset",
    }).formatToParts(date);
    const raw = parts.find((p) => p.type === "timeZoneName")?.value || "GMT";
    return raw.replace("GMT", "UTC");
  } catch {
    return "UTC";
  }
}

function parseOffsetMinutes(offsetLabel) {
  if (offsetLabel === "UTC" || offsetLabel === "GMT") return 0;
  const m = offsetLabel.match(/UTC([+-])(\d{1,2})(?::?(\d{2}))?/);
  if (!m) return 0;
  const sign = m[1] === "-" ? -1 : 1;
  const hours = Number(m[2]);
  const minutes = Number(m[3] || "0");
  return sign * (hours * 60 + minutes);
}

function isDstActive(now, tz) {
  const year = now.getUTCFullYear();
  const jan = parseOffsetMinutes(getOffsetLabel(new Date(Date.UTC(year, 0, 1)), tz));
  const jul = parseOffsetMinutes(getOffsetLabel(new Date(Date.UTC(year, 6, 1)), tz));
  const current = parseOffsetMinutes(getOffsetLabel(now, tz));
  if (jan === jul) return false;
  return current === Math.max(jan, jul);
}

function formatClock(now, tz, prefs) {
  const time = new Intl.DateTimeFormat(prefs.locale, {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    second: prefs.showSeconds ? "2-digit" : undefined,
    hour12: prefs.hourCycle === "H12",
  }).format(now);

  const date = new Intl.DateTimeFormat(prefs.locale, {
    timeZone: tz,
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(now);

  return {
    time,
    date,
    offset: getOffsetLabel(now, tz),
    isDst: isDstActive(now, tz),
  };
}

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function encodeSharedSnapshot(data) {
  return btoa(unescape(encodeURIComponent(JSON.stringify(data))));
}

function decodeSharedSnapshot(text) {
  return JSON.parse(decodeURIComponent(escape(atob(text))));
}

function reorderList(list, fromId, toId) {
  const from = list.findIndex((x) => x.id === fromId);
  const to = list.findIndex((x) => x.id === toId);
  if (from < 0 || to < 0 || from === to) return list;
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export default function WorldClockDashboardPrototype() {
  const [clocks, setClocks] = useState([]);
  const [query, setQuery] = useState("");
  const [label, setLabel] = useState("");
  const [groupInput, setGroupInput] = useState("");
  const [activeGroup, setActiveGroup] = useState("All");
  const [dragId, setDragId] = useState(null);
  const [copied, setCopied] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [prefs, setPrefs] = useState({
    hourCycle: "H24",
    showSeconds: true,
    darkMode: true,
    cardDensity: "LARGE",
    locale: "en-US",
  });
  const [readOnly, setReadOnly] = useState(false);

  const timezoneList = useMemo(() => getSupportedTimezones(), []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shared = params.get("shared");
    if (shared) {
      try {
        const snapshot = decodeSharedSnapshot(shared);
        if (Array.isArray(snapshot?.clocks)) {
          setClocks(snapshot.clocks);
          if (snapshot.prefs) setPrefs(snapshot.prefs);
          setReadOnly(true);
          return;
        }
      } catch {}
    }

    const savedClocks = loadState();
    const savedPrefs = loadPrefs();
    if (savedClocks.length) setClocks(savedClocks);
    else {
      setClocks([
        { id: uid(), timezone: "Asia/Dhaka", label: "Home", group: "Family" },
        { id: uid(), timezone: "Europe/London", label: "London", group: "Clients" },
        { id: uid(), timezone: "Asia/Tokyo", label: "Tokyo Office", group: "Work" },
      ]);
    }
    if (savedPrefs) setPrefs((prev) => ({ ...prev, ...savedPrefs }));
  }, []);

  useEffect(() => {
    if (!readOnly) localStorage.setItem(STORAGE_KEY, JSON.stringify(clocks));
  }, [clocks, readOnly]);

  useEffect(() => {
    if (!readOnly) localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  }, [prefs, readOnly]);

  const [now, setNow] = useState(new Date());
  useEffect(() => {
    let intervalId;
    let timeoutId;

    if (prefs.showSeconds) {
      intervalId = setInterval(() => setNow(new Date()), 1000);
    } else {
      const sync = () => {
        setNow(new Date());
        const delay = 60000 - (Date.now() % 60000);
        timeoutId = setTimeout(() => {
          setNow(new Date());
          intervalId = setInterval(() => setNow(new Date()), 60000);
        }, delay);
      };
      sync();
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [prefs.showSeconds]);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return timezoneList.slice(0, 12);
    return timezoneList
      .filter((tz) => {
        const city = cityFromTimezone(tz).toLowerCase();
        const combined = `${tz.toLowerCase()} ${city} ${countryFromTimezone(tz).toLowerCase()}`;
        return combined.includes(q);
      })
      .slice(0, 12);
  }, [query, timezoneList]);

  const groups = useMemo(() => {
    const values = Array.from(new Set(clocks.map((c) => c.group?.trim()).filter(Boolean)));
    return ["All", ...values];
  }, [clocks]);

  const visibleClocks = useMemo(() => {
    if (activeGroup === "All") return clocks;
    return clocks.filter((c) => (c.group || "") === activeGroup);
  }, [clocks, activeGroup]);

  function addClock(selectedTz) {
    if (readOnly) return;
    const tz = (selectedTz || query).trim();
    if (!tz) return;

    let finalTz = tz;
    if (!isValidTimeZone(finalTz)) {
      const found = timezoneList.find((item) => {
        const city = cityFromTimezone(item).toLowerCase();
        return city === tz.toLowerCase() || item.toLowerCase() === tz.toLowerCase();
      });
      if (!found) {
        alert("Please choose a valid IANA timezone or city from the list.");
        return;
      }
      finalTz = found;
    }

    setClocks((prev) => [
      ...prev,
      {
        id: uid(),
        timezone: finalTz,
        label: label.trim() || cityFromTimezone(finalTz),
        group: groupInput.trim() || "Ungrouped",
      },
    ]);

    setQuery("");
    setLabel("");
    setGroupInput("");
  }

  function removeClock(id) {
    if (readOnly) return;
    setClocks((prev) => prev.filter((c) => c.id !== id));
  }

  function renameClock(id) {
    if (readOnly) return;
    const current = clocks.find((c) => c.id === id);
    const next = window.prompt("Rename clock", current?.label || "");
    if (!next?.trim()) return;
    setClocks((prev) => prev.map((c) => (c.id === id ? { ...c, label: next.trim() } : c)));
  }

  function changeGroup(id) {
    if (readOnly) return;
    const current = clocks.find((c) => c.id === id);
    const next = window.prompt("Update folder/tag", current?.group || "");
    if (next === null) return;
    setClocks((prev) => prev.map((c) => (c.id === id ? { ...c, group: next.trim() || "Ungrouped" } : c)));
  }

  function moveByStep(id, dir) {
    if (readOnly) return;
    setClocks((prev) => {
      const idx = prev.findIndex((c) => c.id === id);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  }

  async function copyState() {
    const text = JSON.stringify({ clocks, prefs }, null, 2);
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function copyShareLink() {
    const snapshot = encodeSharedSnapshot({ clocks, prefs });
    const url = `${window.location.origin}${window.location.pathname}?shared=${encodeURIComponent(snapshot)}`;
    await navigator.clipboard.writeText(url);
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 1500);
  }

  const shell = prefs.darkMode
    ? "min-h-screen bg-slate-950 text-slate-100"
    : "min-h-screen bg-slate-100 text-slate-900";

  const card = prefs.darkMode
    ? "rounded-3xl border border-slate-800 bg-slate-900/80 shadow-xl"
    : "rounded-3xl border border-slate-200 bg-white shadow-xl";

  const subtle = prefs.darkMode ? "text-slate-400" : "text-slate-500";
  const pill = prefs.darkMode
    ? "rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-sm"
    : "rounded-full border border-slate-300 bg-white px-3 py-1 text-sm";

  return (
    <div className={shell}>
      <div className="mx-auto max-w-7xl p-4 md:p-8">
        <div className="mb-6 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <div className={`${card} p-5 md:p-6`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xl font-semibold md:text-2xl">
                  <Globe2 className="h-6 w-6" />
                  World Clock Dashboard
                </div>
                <p className={`mt-1 text-sm ${subtle}`}>
                  Responsive browser prototype. Local persistence in this browser. {readOnly ? "Read-only shared view." : "Editable private preview."}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setPrefs((p) => ({ ...p, darkMode: !p.darkMode }))}
                  className={pill}
                >
                  {prefs.darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>
                {!readOnly && (
                  <>
                    <button onClick={copyState} className={pill}>
                      <div className="flex items-center gap-2"><Copy className="h-4 w-4" /> {copied ? "Copied" : "Copy JSON"}</div>
                    </button>
                    <button onClick={copyShareLink} className={pill}>
                      <div className="flex items-center gap-2"><Share2 className="h-4 w-4" /> {shareCopied ? "Link Copied" : "Share"}</div>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="mt-5 grid gap-3 md:grid-cols-4">
              <label className="block">
                <span className={`mb-1 block text-xs font-medium ${subtle}`}>12 / 24 hour</span>
                <select
                  disabled={readOnly}
                  value={prefs.hourCycle}
                  onChange={(e) => setPrefs((p) => ({ ...p, hourCycle: e.target.value }))}
                  className={`${pill} w-full disabled:opacity-60`}
                >
                  <option value="H24">24-hour</option>
                  <option value="H12">12-hour</option>
                </select>
              </label>
              <label className="block">
                <span className={`mb-1 block text-xs font-medium ${subtle}`}>Show seconds</span>
                <select
                  disabled={readOnly}
                  value={prefs.showSeconds ? "yes" : "no"}
                  onChange={(e) => setPrefs((p) => ({ ...p, showSeconds: e.target.value === "yes" }))}
                  className={`${pill} w-full disabled:opacity-60`}
                >
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </label>
              <label className="block">
                <span className={`mb-1 block text-xs font-medium ${subtle}`}>View</span>
                <select
                  disabled={readOnly}
                  value={prefs.cardDensity}
                  onChange={(e) => setPrefs((p) => ({ ...p, cardDensity: e.target.value }))}
                  className={`${pill} w-full disabled:opacity-60`}
                >
                  <option value="LARGE">Large</option>
                  <option value="COMPACT">Compact</option>
                </select>
              </label>
              <label className="block">
                <span className={`mb-1 block text-xs font-medium ${subtle}`}>Locale</span>
                <input
                  disabled={readOnly}
                  value={prefs.locale}
                  onChange={(e) => setPrefs((p) => ({ ...p, locale: e.target.value || "en-US" }))}
                  className={`${pill} w-full disabled:opacity-60`}
                  placeholder="en-US"
                />
              </label>
            </div>
          </div>

          <div className={`${card} p-5 md:p-6`}>
            <div className="flex items-center gap-2 text-lg font-semibold">
              <Plus className="h-5 w-5" />
              Add clock
            </div>
            <p className={`mt-1 text-sm ${subtle}`}>
              Search city, pick from dropdown, or paste an IANA timezone like <span className="font-mono">Asia/Tokyo</span>.
            </p>

            <div className="mt-4 space-y-3">
              <input
                disabled={readOnly}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addClock()}
                className={`${pill} w-full disabled:opacity-60`}
                placeholder="Search city or paste timezone"
              />
              <input
                disabled={readOnly}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className={`${pill} w-full disabled:opacity-60`}
                placeholder="Custom label (optional)"
              />
              <input
                disabled={readOnly}
                value={groupInput}
                onChange={(e) => setGroupInput(e.target.value)}
                className={`${pill} w-full disabled:opacity-60`}
                placeholder="Folder / tag (e.g. Work)"
              />

              <div className={`max-h-44 overflow-auto rounded-2xl border ${prefs.darkMode ? "border-slate-800" : "border-slate-200"}`}>
                {suggestions.map((tz) => (
                  <button
                    key={tz}
                    disabled={readOnly}
                    onClick={() => addClock(tz)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm ${prefs.darkMode ? "hover:bg-slate-800" : "hover:bg-slate-50"} disabled:opacity-60`}
                  >
                    <span>{cityFromTimezone(tz)}</span>
                    <span className={subtle}>{tz}</span>
                  </button>
                ))}
              </div>

              <button
                disabled={readOnly}
                onClick={() => addClock()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 py-3 font-medium text-white transition hover:bg-blue-500 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" /> Add Clock
              </button>
            </div>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          {groups.map((g) => (
            <button
              key={g}
              onClick={() => setActiveGroup(g)}
              className={`${pill} ${activeGroup === g ? "ring-2 ring-blue-500" : ""}`}
            >
              {g}
            </button>
          ))}
        </div>

        <div className="mb-3 flex items-center gap-2 text-sm">
          <Folder className="h-4 w-4" />
          <span className={subtle}>Reorder by drag-and-drop or use the arrow buttons.</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visibleClocks.map((clock) => {
            const display = formatClock(now, clock.timezone, prefs);
            const city = cityFromTimezone(clock.timezone);
            const country = countryFromTimezone(clock.timezone);
            const bigTime = prefs.cardDensity === "LARGE" ? "text-4xl md:text-5xl" : "text-2xl md:text-3xl";

            return (
              <div
                key={clock.id}
                draggable={!readOnly}
                onDragStart={() => setDragId(clock.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (!readOnly && dragId && dragId !== clock.id) {
                    setClocks((prev) => reorderList(prev, dragId, clock.id));
                  }
                  setDragId(null);
                }}
                onDragEnd={() => setDragId(null)}
                className={`${card} p-5 ${dragId === clock.id ? "opacity-60" : ""}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-base font-semibold md:text-lg">{clock.label}</div>
                    <div className={`mt-1 text-sm ${subtle}`}>
                      {city}, {country}
                    </div>
                    <div className={`mt-1 text-xs ${subtle}`}>{clock.timezone}</div>
                  </div>

                  {!readOnly && (
                    <div className="flex flex-wrap gap-1">
                      <button onClick={() => moveByStep(clock.id, -1)} className={pill} title="Move up"><ArrowUp className="h-4 w-4" /></button>
                      <button onClick={() => moveByStep(clock.id, 1)} className={pill} title="Move down"><ArrowDown className="h-4 w-4" /></button>
                      <button onClick={() => renameClock(clock.id)} className={pill} title="Rename"><Pencil className="h-4 w-4" /></button>
                      <button onClick={() => changeGroup(clock.id)} className={pill} title="Change group"><Folder className="h-4 w-4" /></button>
                      <button onClick={() => removeClock(clock.id)} className={pill} title="Delete"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  )}
                </div>

                <div className={`mt-5 font-semibold tracking-tight ${bigTime}`}>
                  {display.time}
                </div>

                <div className={`mt-2 text-sm ${subtle}`}>{display.date}</div>

                <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
                  <div className={`rounded-2xl border p-3 ${prefs.darkMode ? "border-slate-800" : "border-slate-200"}`}>
                    <div className={subtle}>Offset</div>
                    <div className="mt-1 font-medium">{display.offset}</div>
                  </div>
                  <div className={`rounded-2xl border p-3 ${prefs.darkMode ? "border-slate-800" : "border-slate-200"}`}>
                    <div className={subtle}>DST</div>
                    <div className="mt-1 font-medium">{display.isDst ? "Yes" : "No"}</div>
                  </div>
                  <div className={`rounded-2xl border p-3 ${prefs.darkMode ? "border-slate-800" : "border-slate-200"}`}>
                    <div className={subtle}>Group</div>
                    <div className="mt-1 font-medium">{clock.group || "—"}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {visibleClocks.length === 0 && (
          <div className={`${card} mt-4 p-8 text-center`}>
            <Clock3 className="mx-auto h-10 w-10 opacity-60" />
            <div className="mt-3 text-lg font-medium">No clocks in this view</div>
            <div className={`mt-1 text-sm ${subtle}`}>Add one from the panel above or switch to another group.</div>
          </div>
        )}

        <div className={`mt-8 text-xs ${subtle}`}>
          This is a functional in-chat prototype: browser-side live updates, local storage, grouping, reorder, rename/delete, preferences, and a simple read-only share snapshot. It does not include production auth or a real backend database.
        </div>
      </div>
    </div>
  );
}
