"use client";

import { useEffect, useRef, useState } from "react";
import { searchPlaces, type Place } from "@/lib/geocode";

/**
 * Debounced address autocomplete (BAN + Photon via /api/geocode) with full
 * keyboard navigation, plus a geolocation shortcut.
 */
export default function AddressInput({
  value,
  onSelect,
}: {
  value: Place | null;
  onSelect: (p: Place | null) => void;
}) {
  const [query, setQuery] = useState(value?.label ?? "");
  const [places, setPlaces] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  const rootRef = useRef<HTMLDivElement>(null);
  const skipNextSearch = useRef(false);

  useEffect(() => {
    setQuery(value?.label ?? "");
  }, [value]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, []);

  function runSearch(q: string) {
    abortRef.current?.abort();
    if (q.trim().length < 3) {
      setPlaces([]);
      setOpen(false);
      setBusy(false);
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true);
    searchPlaces(q, ctrl.signal)
      .then((res) => {
        if (ctrl.signal.aborted) return;
        setPlaces(res);
        setOpen(res.length > 0);
        setActive(res.length > 0 ? 0 : -1);
      })
      .catch(() => {})
      .finally(() => {
        if (!ctrl.signal.aborted) setBusy(false);
      });
  }

  function onChange(q: string) {
    setQuery(q);
    onSelect(null); // typing invalidates the previous pick
    if (skipNextSearch.current) {
      skipNextSearch.current = false;
      return;
    }
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => runSearch(q), 260);
  }

  function pick(p: Place) {
    skipNextSearch.current = true;
    clearTimeout(debounceRef.current);
    abortRef.current?.abort();
    setBusy(false);
    setQuery(p.label);
    setPlaces([]);
    setOpen(false);
    onSelect(p);
  }

  function locate() {
    if (!navigator.geolocation || locating) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        pick({
          id: "geoloc",
          label: "Ma position",
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => setLocating(false),
      { timeout: 9000, maximumAge: 60000 }
    );
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!open || !places.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % places.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a - 1 + places.length) % places.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active >= 0) pick(places[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <svg
            viewBox="0 0 24 24"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-accent"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11Z" />
            <circle cx="12" cy="10" r="2.5" />
          </svg>
          <input
            value={query}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            onFocus={() => places.length && setOpen(true)}
            placeholder="Ville, adresse…"
            spellCheck={false}
            className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-3 pl-10 pr-9 text-sm text-ink placeholder:text-muted/60 outline-none transition focus:border-accent/60 focus:bg-white/[0.06] focus:shadow-glow-sm"
          />
          {busy && (
            <span className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin rounded-full border-2 border-white/15 border-t-accent" />
          )}
          {!busy && value && (
            <svg
              viewBox="0 0 24 24"
              className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-accent"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
            >
              <path d="M5 13l4 4L19 7" />
            </svg>
          )}
        </div>
        <button
          onClick={locate}
          title="Utiliser ma position"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-muted transition hover:border-accent/60 hover:text-accent"
        >
          {locating ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/15 border-t-accent" />
          ) : (
            <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
            </svg>
          )}
        </button>
      </div>

      {open && (
        <ul className="glass absolute z-50 mt-2 w-full overflow-hidden rounded-xl py-1">
          {places.map((p, i) => (
            <li key={p.id}>
              <button
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(p)}
                className={`block w-full truncate px-4 py-2.5 text-left text-[13px] transition ${
                  i === active ? "bg-accent/15 text-ink" : "text-muted"
                }`}
              >
                {p.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
