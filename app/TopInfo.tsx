"use client";

import { useEffect, useMemo, useState } from "react";
import { greeting } from "@/lib/greeting";
import { daysBetween, localDateKey, zonedParts } from "@/lib/time";
import type { Data } from "./shared";

// The workspace's top line: a time-of-day message, a live clock, where you are
// now (browser location, falling back to DC), Boulder and Stanford side by side (local time, weather now / today / tomorrow, sunrise
// and sunset — Open-Meteo, free and keyless, fetched by the browser), and the
// countdown to the next trip from travel.jascui.com.

type Place = { id: string; name: string; lat: number; lon: number; tz: string };
const PLACES: Place[] = [
  { id: "boulder", name: "Boulder", lat: 40.015, lon: -105.2705, tz: "America/Denver" },
  { id: "stanford", name: "Stanford", lat: 37.4275, lon: -122.1697, tz: "America/Los_Angeles" },
];

const DC: Place = { id: "here", name: "DC", lat: 38.9072, lon: -77.0369, tz: "America/New_York" };
const HERE_KEY = "tasks.here.v1";

/** Rough distance in km, to skip the "here" tile when you're in Boulder or Stanford. */
function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
}

/** Where this device is now: the browser's location (rounded to ~1 km) named by a keyless reverse geocoder; DC until known or if location is off. */
function useHere(): Place {
  const [here, setHere] = useState<{ name: string; lat: number; lon: number }>(DC);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(HERE_KEY) ?? "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the last place only exists in the browser
      if (saved && typeof saved.name === "string" && Number.isFinite(saved.lat) && Number.isFinite(saved.lon)) setHere(saved);
    } catch {}
    if (!("geolocation" in navigator)) return;
    let stop = false;
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Math.round(pos.coords.latitude * 100) / 100;
        const lon = Math.round(pos.coords.longitude * 100) / 100;
        let name = "Here";
        try {
          const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
          const j = await r.json();
          name = j.principalSubdivisionCode === "US-DC" ? "DC" : j.city || j.locality || name;
        } catch {}
        if (stop) return;
        const next = { name, lat, lon };
        setHere(next);
        try {
          localStorage.setItem(HERE_KEY, JSON.stringify(next));
        } catch {}
      },
      () => {},
      { maximumAge: 30 * 60_000, timeout: 15_000 },
    );
    return () => {
      stop = true;
    };
  }, []);
  // Open-Meteo works out the time zone from the coordinates ("auto").
  return useMemo(() => ({ id: "here", name: here.name, lat: here.lat, lon: here.lon, tz: "auto" }), [here.name, here.lat, here.lon]);
}

type Weather = {
  /** The place's time zone as Open-Meteo reports it (needed when asked for "auto"). */
  tz: string;
  now: { temp: number; code: number } | null;
  days: { max: number; min: number; code: number; rain: number; sunrise: string; sunset: string }[];
};

/** WMO weather codes → a symbol and a word. */
function sky(code: number): { icon: string; text: string } {
  if (code === 0) return { icon: "☀️", text: "Clear" };
  if (code <= 2) return { icon: "🌤️", text: "Partly cloudy" };
  if (code === 3) return { icon: "☁️", text: "Cloudy" };
  if (code === 45 || code === 48) return { icon: "🌫️", text: "Fog" };
  if (code >= 51 && code <= 57) return { icon: "🌦️", text: "Drizzle" };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { icon: "🌧️", text: "Rain" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { icon: "🌨️", text: "Snow" };
  if (code >= 95) return { icon: "⛈️", text: "Storms" };
  return { icon: "🌡️", text: "" };
}

const hhmm = (iso: string) => {
  const [h, m] = iso.slice(11, 16).split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

function useWeather(place: Place): Weather | null {
  const [weather, setWeather] = useState<Weather | null>(null);
  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const url =
          `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}` +
          `&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset` +
          `&temperature_unit=fahrenheit&timezone=${encodeURIComponent(place.tz)}&forecast_days=2`;
        const r = await fetch(url);
        if (!r.ok) return;
        const j = await r.json();
        if (stop) return;
        const d = j.daily ?? {};
        setWeather({
          tz: j.timezone || place.tz,
          now: j.current ? { temp: Math.round(j.current.temperature_2m), code: j.current.weather_code } : null,
          days: (d.time ?? []).map((_: string, i: number) => ({
            max: Math.round(d.temperature_2m_max[i]),
            min: Math.round(d.temperature_2m_min[i]),
            code: d.weather_code[i],
            rain: d.precipitation_probability_max?.[i] ?? 0,
            sunrise: d.sunrise[i],
            sunset: d.sunset[i],
          })),
        });
      } catch {}
    };
    load();
    const t = setInterval(load, 30 * 60_000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [place]);
  return weather;
}

function timeIn(now: Date, tz: string, seconds = false) {
  return now.toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", second: seconds ? "2-digit" : undefined });
}

function CityTile({ place, clock }: { place: Place; clock: Date | null }) {
  const weather = useWeather(place);
  const [w0, w1] = weather?.days ?? [];
  const tz = place.tz === "auto" ? weather?.tz : place.tz;
  return (
    <div className="info-tile city" title={`${place.name} weather`}>
      <span className="info-label">
        {place.name} · <span className="mono">{clock && tz ? timeIn(clock, tz) : "--:--"}</span>
      </span>
      <span className="info-value">
        {w0 ? (
          <>
            {sky(weather?.now?.code ?? w0.code).icon} {weather?.now ? `${weather.now.temp}°` : ""} <span className="info-sub">{w0.max}°/{w0.min}°</span>
            {w1 && (
              <span className="info-sub">
                {" "}
                · Tmrw {sky(w1.code).icon} {w1.max}°/{w1.min}°{w1.rain >= 20 ? ` ${w1.rain}%` : ""}
              </span>
            )}
          </>
        ) : (
          <span className="info-sub">Weather…</span>
        )}
      </span>
      {w0 && (
        <span className="info-sub small-line">
          ↑ {hhmm(w0.sunrise)} · ↓ {hhmm(w0.sunset)}
        </span>
      )}
    </div>
  );
}

/** One place on the phone's single line: name, time and the weather now. */
function CityLine({ place, clock }: { place: Place; clock: Date | null }) {
  const weather = useWeather(place);
  // "auto" is where you are, and the phone already shows that time.
  const time = clock && place.tz !== "auto" ? timeIn(clock, place.tz) : "";
  return (
    <span className="city-line">
      {place.name}
      {time && <span className="mono"> {time}</span>}
      {weather?.now && ` ${sky(weather.now.code).icon} ${weather.now.temp}°`}
    </span>
  );
}

export function TopInfo({ data, compact }: { data: Data; compact?: boolean }) {
  // The clock ticks every second; it starts empty so the server render and the first client render agree.
  const [clock, setClock] = useState<Date | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock only exists in the browser
    setClock(new Date());
    const t = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const here = useHere();
  const places = PLACES.some((p) => km(p, here) < 40) ? PLACES : [here, ...PLACES];

  const now = clock ?? data.now;
  const parts = zonedParts(now, data.tz);
  const weekday = new Date(Date.UTC(parts.y, parts.m - 1, parts.d)).getUTCDay();
  const message = greeting(parts.h, weekday);
  const dateLine = now.toLocaleDateString("en-US", { timeZone: data.tz, weekday: "long", month: "long", day: "numeric" });

  // Next trip: the first that hasn't ended.
  const today = localDateKey(now, data.tz);
  const trip = data.trips.find((t) => t.endDate >= today);
  const tripDays = trip ? daysBetween(today, trip.startDate) : null;

  const tiles = (
    <>
      <div className="info-tile clock">
        <span className="info-label">Now</span>
        <span className="info-value mono">{clock ? timeIn(clock, data.tz, true) : "--:--:--"}</span>
      </div>
      {places.map((p) => (
        <CityTile key={p.id} place={p} clock={clock} />
      ))}
      <div className="info-tile">
        <span className="info-label">{trip ? `Next trip · ${trip.name}` : "Next trip"}</span>
        <span className="info-value">
          {tripDays == null ? "None planned" : tripDays > 0 ? `${tripDays} day${tripDays === 1 ? "" : "s"}` : tripDays === 0 ? "Today!" : "Underway"}
        </span>
      </div>
    </>
  );

  if (compact) {
    return (
      <div className="top-info compact">
        <p className="greeting">{message}</p>
        <div className="city-lines">
          {places.map((p) => (
            <CityLine key={p.id} place={p} clock={clock} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="top-info">
      <div className="brand">
        <span className="eyebrow-sm">Workspace · {dateLine}</span>
        <p className="greeting">{message}</p>
      </div>
      <div className="info-strip">{tiles}</div>
    </div>
  );
}
