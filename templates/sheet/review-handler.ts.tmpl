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
// and the sheet polls this endpoint, so its replies show up. Web-standard Request and Response with node:fs, so
// it runs in Bun, Node, a Next route handler or a Vite dev server alike.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

type Review = { items: Record<string, { verdict?: string | null; thread: { author: string; text: string; at: string; images?: string[] }[] }> };
const VERDICTS = ["approve", "change", "discuss"];
const json = (data: unknown, status = 200) => Response.json(data, { status });
const read = (path: string) => readFile(path).catch(() => null);
const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

export async function handleReview(req: Request, file: string): Promise<Response | null> {
  const url = new URL(req.url);
  if (url.pathname === "/api/design/shot" && req.method === "GET") {
    const name = url.searchParams.get("name") ?? "";
    if (!/^shots\/[a-z0-9.-]+$/i.test(name)) return json({ ok: false, error: "no such picture" }, 404);
    const bytes = await read(join(dirname(file), name));
    return bytes ? new Response(new Uint8Array(bytes), { headers: { "content-type": TYPES[name.split(".").pop()!.toLowerCase()] ?? "application/octet-stream" } }) : json({ ok: false, error: "no such picture" }, 404);
  }
  if (url.pathname !== "/api/design/review") return null;
  const saved = await read(file);
  const now: Review = saved ? JSON.parse(saved.toString("utf8")) : { items: {} };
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
    await writeFile(join(dirname(file), "shots", name), Buffer.from(m[2]!, "base64"));
    shots.push(`shots/${name}`);
  }
  if (text?.trim() || shots.length) item.thread.push({ author: "you", text: (text ?? "").trim().slice(0, 4000), at: new Date().toISOString(), ...(shots.length ? { images: shots } : {}) });
  // written whole or not at all: the agent writes the same file
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(now, null, 2)}\n`);
  await rename(tmp, file);
  return json(now);
}
