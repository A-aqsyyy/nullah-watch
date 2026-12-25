import { createClient } from "@supabase/supabase-js";

const PROMPT = `You inspect photos of street drains. Reply only as JSON:
{"blockage_score": 0-100, "waste_type": "short, e.g. plastic, mud, leaves, mixed, none",
"reason": "one sentence on what is visible", "advice": "one sentence on what the city team should do"}
Use 0 if there is no drain or no blockage. Never advise the public to enter or touch a drain.`;

const MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

async function askGemini(mimeType: string, image: string) {
  let problem = "";
  for (const model of MODELS) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
        body: JSON.stringify({
          contents: [{ parts: [{ inline_data: { mime_type: mimeType, data: image } }, { text: PROMPT }] }],
          generationConfig: { responseMimeType: "application/json" },
        }),
      }
    );
    if (res.ok) {
      const answer = await res.json();
      return JSON.parse(answer.candidates[0].content.parts[0].text);
    }
    problem = `${model}: ${res.status}`;
    console.log("Model failed:", problem);
  }
  throw new Error(`All models failed. Last: ${problem}`);
}

async function rainNext3Days(lat: number, lng: number) {
  const res = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=precipitation_sum&forecast_days=3&timezone=auto`
  );
  if (!res.ok) throw new Error(`Weather ${res.status}`);
  const days: number[] = (await res.json()).daily.precipitation_sum;
  return days.reduce((total, d) => total + (d ?? 0), 0);
}

const riskFor = (blockage: number, rain: number) =>
  Math.round(blockage * (0.6 + 0.4 * Math.min(rain / 50, 1)));

export async function POST() {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
  const { data: reports, error } = await db.from("reports").select("*").eq("status", "pending");
  if (error) {
    console.error("DB error:", error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }

  let analysed = 0;
  for (const r of reports) {
    try {
      const update: Record<string, string | number> = {};
      let blockage: number | null = r.blockage_score;

      if ((blockage == null || r.reason == null) && analysed < 3) {
        analysed++;
        const photo = await db.storage.from("report-photos").download(r.photo_path);
        if (photo.error) throw photo.error;
        const image = Buffer.from(await photo.data.arrayBuffer()).toString("base64");
        const ai = await askGemini(photo.data.type, image);
        const score = Number(ai.blockage_score);
        if (!Number.isFinite(score)) throw new Error("AI gave no score");
        blockage = Math.round(Math.min(100, Math.max(0, score)));
        Object.assign(update, {
          blockage_score: blockage,
          waste_type: String(ai.waste_type ?? ""),
          reason: String(ai.reason ?? ""),
          advice: String(ai.advice ?? ""),
        });
      }
      if (blockage == null) continue;

      // Refreshed on every visit, so risk follows the latest forecast
      const rain = await rainNext3Days(r.latitude, r.longitude);
      Object.assign(update, { rain_mm: rain, risk_score: riskFor(blockage, rain) });

      const saved = await db.from("reports").update(update).eq("id", r.id);
      if (saved.error) throw saved.error;
    } catch (e) {
      console.error("Scoring failed:", e);
    }
  }
  return Response.json({ checked: reports.length });
}