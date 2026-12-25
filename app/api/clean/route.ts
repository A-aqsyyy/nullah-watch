import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  const { id, code } = await request.json();
  if (!process.env.ADMIN_CODE || code !== process.env.ADMIN_CODE) {
    return Response.json({ error: "Wrong team code" }, { status: 401 });
  }
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
  const { error } = await db.from("reports").update({ status: "cleared" }).eq("id", id);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}