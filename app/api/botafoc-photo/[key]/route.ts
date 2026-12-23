import {NextResponse} from "next/server";
import {createClient} from "../../../../lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, {params}: {params: Promise<{key: string}>}) {
  const headers = {
    "Cache-Control": "private, no-store, max-age=0",
    "Vary": "Cookie",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  };
  const fail = (status: number) => new NextResponse(null, {status, headers});
  const {key} = await params;
  if (!/^[a-z0-9-]{1,60}$/.test(key)) return fail(404);
  const db = await createClient();
  const {data: auth, error: authError} = await db.auth.getUser();
  if (authError || !auth.user) return fail(401);
  const {data: project, error: projectError} = await db.from("projects")
    .select("id").eq("slug", "marina-botafoch-apartment").eq("status", "active").maybeSingle();
  if (projectError || !project) return fail(404);
  // RLS requires an active profile, explicit project access, and an active rental offering grant.
  const {data: photo, error} = await db.from("mzs_project_photos")
    .select("webp_base64").eq("project_id", project.id).eq("photo_key", key).maybeSingle();
  if (error || !photo || typeof photo.webp_base64 !== "string") return fail(404);
  const bytes = Buffer.from(photo.webp_base64, "base64");
  if (bytes.length < 16 || bytes.toString("ascii", 0, 4) !== "RIFF" ||
      bytes.toString("ascii", 8, 12) !== "WEBP") return fail(404);
  return new NextResponse(new Uint8Array(bytes), {headers: {
    ...headers, "Content-Type": "image/webp", "Content-Disposition": "inline",
  }});
}
