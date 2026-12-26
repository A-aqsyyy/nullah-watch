"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import "leaflet/dist/leaflet.css";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
);

type Report = {
  id: string; latitude: number; longitude: number; photo_path: string;
  area_name: string | null; blockage_score: number | null;
  rain_mm: number | null; risk_score: number | null;
  waste_type: string | null; reason: string | null; advice: string | null;
};

function level(risk: number | null) {
  if (risk == null) return { word: "Not scored", color: "#6b7f86" };
  if (risk >= 50) return { word: "High", color: "#c2362b" };
  if (risk >= 25) return { word: "Medium", color: "#b86e00" };
  return { word: "Low", color: "#2e7d4f" };
}

const photoUrl = (path: string) =>
  supabase.storage.from("report-photos").getPublicUrl(path).data.publicUrl;

// Reports within 30 m are treated as one drain. The list arrives sorted by risk,
// so the first report in each group is the most urgent one.
function metres(a: Report, b: Report) {
  const x = (b.longitude - a.longitude) * Math.cos((a.latitude * Math.PI) / 180);
  return Math.hypot(x, b.latitude - a.latitude) * 111320;
}

function groupNearby(list: Report[]) {
  const groups: Report[][] = [];
  for (const r of list) {
    const near = groups.find((g) => metres(g[0], r) <= 30);
    if (near) near.push(r);
    else groups.push([r]);
  }
  return groups;
}

export default function MapPage() {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const markers = useRef(new Map<string, import("leaflet").CircleMarker>());
  const [reports, setReports] = useState<Report[]>([]);
  const [message, setMessage] = useState("AI is checking new photos...");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      await fetch("/api/score", { method: "POST" }).catch(() => {});
      const { data, error } = await supabase
        .from("reports").select("*").eq("status", "pending")
        .order("risk_score", { ascending: false, nullsFirst: false });
      if (cancelled || !box.current) return;
      if (error) return setMessage(`Could not load reports: ${error.message}`);

      const map = L.map(box.current, { scrollWheelZoom: false }).setView([20, 20], 2);
      mapRef.current = map;
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap contributors",
      }).addTo(map);

      const list = data as Report[];
      for (const group of groupNearby(list)) {
        const r = group[0];
        const { word, color } = level(r.risk_score);
        const popup = document.createElement("p");
        popup.textContent = `${r.area_name || "Unknown area"}: ${word} risk, ${group.length} report(s)`;
        markers.current.set(r.id, L.circleMarker([r.latitude, r.longitude], {
          radius: 11, color, fillOpacity: 0.6,
        }).bindPopup(popup).addTo(map));
      }
      if (list.length) {
        map.fitBounds(list.map((r) => [r.latitude, r.longitude] as [number, number]),
          { maxZoom: 15, padding: [40, 40] });
      }
      setReports(list);
      setMessage(list.length ? "" : "No open reports. Report a drain to start the list.");
    })();

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  function focus(r: Report) {
    mapRef.current?.setView([r.latitude, r.longitude], 16);
    markers.current.get(r.id)?.openPopup();
    box.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function markCleaned(ids: string[]) {
    if (ids.length > 1 && !window.confirm(`Clear all ${ids.length} reports for this drain?`)) return;
    const code = window.prompt("Enter the city team code");
    if (!code) return;
    for (const id of ids) {
      const res = await fetch("/api/clean", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, code }),
      });
      if (!res.ok) return setMessage("Not marked. Check the team code and try again.");
    }
    window.location.reload();
  }

  const drains = groupNearby(reports);
  const high = drains.filter((g) => (g[0].risk_score ?? 0) >= 50).length;
  const rain = Math.max(0, ...reports.map((r) => r.rain_mm ?? 0));
  const stats = [
    { value: drains.length, label: "Drains to clean" },
    { value: high, label: "High risk" },
    { value: `${Math.round(rain)} mm`, label: "Highest 3-day rain forecast" },
  ];

  return (
    <main>
      <header className="band !pb-16">
        <div className="wrap !max-w-6xl">
          <nav className="top">
            <span className="brand">NullahWatch</span>
            <Link href="/" className="link">Report a drain</Link>
          </nav>
          <h1 className="title" style={{ fontSize: "clamp(1.6rem,4vw,2.4rem)", marginTop: 20, maxWidth: "none" }}>
            Which drain needs cleaning first?
          </h1>
        </div>
      </header>

      <div className="px-4 pb-10">
        <div className="wrap !max-w-6xl">
          <dl className="sheet grid grid-cols-3 gap-3 !p-4">
            {stats.map((s) => (
              <div key={s.label} className="flex flex-col-reverse justify-end">
                <dt className="text-sm">{s.label}</dt>
                <dd className="text-3xl font-extrabold">{s.value}</dd>
              </div>
            ))}
          </dl>
          <p role="status" className="mt-3 font-semibold">{message}</p>

          <div className="mt-3 grid gap-4 lg:grid-cols-[3fr_2fr]">
            <div ref={box} className="h-[55vh] rounded-xl lg:sticky lg:top-4 lg:h-[70vh]"
              style={{ isolation: "isolate" }} />
            <ol className="space-y-3">
              {drains.map((group, i) => {
                const r = group[0];
                const { word, color } = level(r.risk_score);
                return (
                  <li key={r.id}>
                    <button onClick={() => focus(r)} className="row" style={{ borderLeft: `8px solid ${color}` }}>
                      <span className="text-xl font-extrabold">#{i + 1}</span>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photoUrl(r.photo_path)} alt="Reported drain"
                        className="h-16 w-20 rounded-lg object-cover" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{r.area_name || "Unknown area"}</span>
                        <span className="block text-sm">Blockage {r.blockage_score ?? "?"}%</span>
                        {group.length > 1 && (
                          <span className="block text-sm font-semibold">{group.length} reports of this drain</span>
                        )}
                      </span>
                      <span className="text-right font-extrabold" style={{ color }}>
                        {word}
                        <span className="block text-sm">{r.risk_score ?? ""}</span>
                      </span>
                    </button>
                    {r.reason && (
                      <div className="px-3 py-2 text-sm">
                        <p><b>AI sees:</b> {r.reason} ({r.waste_type})</p>
                        <p><b>Action:</b> {r.advice}</p>
                      </div>
                    )}
                    {group.length > 1 && (
                      <div className="flex flex-wrap gap-2 px-3 py-2">
                        {group.slice(1).map((other) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img key={other.id} src={photoUrl(other.photo_path)} alt="Another report of this drain"
                            className="h-12 w-16 rounded object-cover" />
                        ))}
                      </div>
                    )}
                    <button onClick={() => markCleaned(group.map((g) => g.id))} className="px-3 text-sm font-semibold underline">
                      Mark as cleaned
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </main>
  );
}
