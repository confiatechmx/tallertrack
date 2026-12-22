import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  try {
    const supabase = await createClient();
    const { error } = await supabase
      .from("tenant_domains")
      .select("id", { head: true, count: "exact" })
      .limit(1);

    const latencyMs = Date.now() - startedAt;

    if (error) {
      return NextResponse.json(
        { ok: false, status: "degraded", db: "error", latencyMs, error: error.message },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { ok: true, status: "healthy", db: "ok", latencyMs, timestamp: new Date().toISOString() },
      { status: 200 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "unknown_error";
    return NextResponse.json(
      { ok: false, status: "unhealthy", latencyMs: Date.now() - startedAt, error: message },
      { status: 503 }
    );
  }
}
