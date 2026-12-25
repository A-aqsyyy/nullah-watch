"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
);

export default function Home() {
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [area, setArea] = useState("");
  const [description, setDescription] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  function choose(file: File | undefined) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return setMessage("This photo is over 5 MB. Choose a smaller one.");
    if (preview) URL.revokeObjectURL(preview);
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
    setMessage("");
    setSent(false);
  }

  function locate() {
    setMessage("Finding your location...");
    navigator.geolocation.getCurrentPosition(
      async ({ coords: c }) => {
        setCoords({ lat: c.latitude, lng: c.longitude });
        setMessage("");
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=en&lat=${c.latitude}&lon=${c.longitude}`
          );
          const a = (await res.json()).address;
          const name = [a.suburb ?? a.neighbourhood ?? a.village, a.city ?? a.town ?? a.county, a.country]
            .filter(Boolean).join(", ");
          setArea((current) => current || name);
        } catch {
          // The area name is optional, so the person can type it.
        }
      },
      () => setMessage("Allow location access, then try again."),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!photo || !coords) return;
    setBusy(true);
    setMessage("");

    const path = `${crypto.randomUUID()}.${photo.name.split(".").pop()}`;
    const upload = await supabase.storage.from("report-photos").upload(path, photo);
    const error =
      upload.error ??
      (await supabase.from("reports").insert({
        photo_path: path, latitude: coords.lat, longitude: coords.lng,
        area_name: area, description,
      })).error;

    setBusy(false);
    if (error) return setMessage(`Could not send: ${error.message}`);
    setSent(true);
    setPhoto(null); setPreview(""); setCoords(null); setArea(""); setDescription("");
  }

  const step = (n: number, text: string, done: boolean) => (
    <h2 className="mb-2 flex items-center gap-2 font-semibold">
      <span className="grid h-7 w-7 place-items-center rounded-full text-sm text-white"
        style={{ background: done ? "#2e7d4f" : "#10303f" }}>
        {done ? "✓" : n}
      </span>
      {text}
    </h2>
  );

  return (
    <main>
      <header className="band !pb-16">
        <div className="wrap">
          <nav className="top">
            <span className="brand">NullahWatch</span>
            <Link href="/map" className="link">View map</Link>
          </nav>
          <h1 className="title" style={{ fontSize: "clamp(1.6rem,4vw,2.4rem)", marginTop: 20, maxWidth: "none" }}>
            Report a blocked drain before the rain does
          </h1>
        </div>
      </header>

      <div className="px-4 pb-10">
        <form onSubmit={submit} className="sheet wrap space-y-6 !max-w-lg">
          <section>
            {step(1, "Photo of the drain", !!photo)}
            <label className="field drop !p-3">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="Your photo" className="mx-auto max-h-56 rounded-lg" />
              ) : (
                <span className="block py-5">Take or choose a photo</span>
              )}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only"
                onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </section>

          <section>
            {step(2, "Where is it?", !!coords)}
            <button type="button" onClick={locate} className="ghost">
              {coords ? "Update my location" : "Use my location"}
            </button>
            <input className="field" aria-label="Area name" placeholder="Area, city (filled automatically)"
              value={area} onChange={(e) => setArea(e.target.value)} />
            <p className="mt-1 text-xs">Area names from OpenStreetMap contributors</p>
          </section>

          <section>
            {step(3, "Send it", sent)}
            <textarea className="field !mt-0 mb-3" rows={2} aria-label="What is blocking it?"
              placeholder="What is blocking it? (optional)" value={description}
              onChange={(e) => setDescription(e.target.value)} />
            <button disabled={busy || !photo || !coords} className="btn">
              {busy ? "Sending..." : "Send report"}
            </button>
          </section>

          <p role="status" className="font-semibold">{message}</p>
          {sent && (
            <p className="font-semibold">
              Report sent. <Link href="/map" className="underline">See its risk score on the map</Link>
            </p>
          )}
        </form>
      </div>
    </main>
  );
}