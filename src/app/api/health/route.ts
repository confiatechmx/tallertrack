import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("fn_get_public_tenant_branding", {
      p_domain: "tallertrack.com",
      p_subdomain: "",
    });

    const latencyMs = Date.now() - startedAt;

    if (error) {
      return NextResponse.json(
        { ok: false, status: "degraded", db: "error", latencyMs },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { ok: true, status: "healthy", db: "ok", latencyMs, timestamp: new Date().toISOString() },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { ok: false, status: "unhealthy", latencyMs: Date.now() - startedAt },
      { status: 503 }
    );
  }
}
