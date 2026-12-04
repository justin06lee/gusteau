// The design sheet's review endpoint: what `gusteau sheet serve` runs, and what `gusteau sheet init` writes into a project.
// Mount it in the app's server before its other routes:
//
//   const r = await handleReview(req, "design/review.json"); if (r) return r;
//
// GET  /api/design/review                                   the review file
// POST /api/design/review  { id, verdict?, text?, images? }  sets the verdict, adds the note as "you"
// GET  /api/design/shot?name=shots/<file>                   a picture pasted into a note
//
// Pictures go beside the review file, under shots/. The agent answers in the same file (`gusteau review reply`),
// and the sheet polls this endpoint, so its replies show up. Bun; on another server the same three routes are
// a few lines each.
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";

type Review = { items: Record<string, { verdict?: string | null; thread: { author: string; text: string; at: string; images?: string[] }[] }> };
const VERDICTS = ["approve", "change", "discuss"];
const json = (data: unknown, status = 200) => Response.json(data, { status });

export async function handleReview(req: Request, file: string): Promise<Response | null> {
  const url = new URL(req.url);
  if (url.pathname === "/api/design/shot" && req.method === "GET") {
    const name = url.searchParams.get("name") ?? "";
    if (!/^shots\/[a-z0-9.-]+$/i.test(name)) return json({ ok: false, error: "no such picture" }, 404);
    const f = Bun.file(join(dirname(file), name));
    return (await f.exists()) ? new Response(f) : json({ ok: false, error: "no such picture" }, 404);
  }
  if (url.pathname !== "/api/design/review") return null;
  const now: Review = (await Bun.file(file).exists()) ? await Bun.file(file).json() : { items: {} };
  if (req.method !== "POST") return json(now);
  const { id, verdict, text, images } = (await req.json().catch(() => ({}))) as { id?: string; verdict?: string | null; text?: string; images?: string[] };
  if (!id || typeof id !== "string") return json({ ok: false, error: "which item?" }, 400);
  const item = (now.items[id] ??= { thread: [] });
  if (verdict !== undefined) item.verdict = verdict && VERDICTS.includes(verdict) ? verdict : null;
  const shots: string[] = [];
  for (const [i, data] of (Array.isArray(images) ? images : []).slice(0, 6).entries()) {
    const m = /^data:image\/(png|jpe?g|gif|webp);base64,(.+)$/.exec(String(data));
    if (!m) continue;
    const name = `${id.replace(/[^a-z0-9-]/gi, "")}-${Date.now()}-${i}.${m[1] === "jpeg" ? "jpg" : m[1]}`;
    await mkdir(join(dirname(file), "shots"), { recursive: true });
    await Bun.write(join(dirname(file), "shots", name), Buffer.from(m[2]!, "base64"));
    shots.push(`shots/${name}`);
  }
  if (text?.trim() || shots.length) item.thread.push({ author: "you", text: (text ?? "").trim().slice(0, 4000), at: new Date().toISOString(), ...(shots.length ? { images: shots } : {}) });
  await mkdir(dirname(file), { recursive: true });
  await Bun.write(file, `${JSON.stringify(now, null, 2)}\n`);
  return json(now);
}
