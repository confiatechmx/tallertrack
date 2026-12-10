import * as Sentry from "@sentry/nextjs";
import type { Instrumentation } from "next";
import { emitTallerTrackPulse } from "@/lib/pulse";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("../sentry.server.config");
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("../sentry.edge.config");
  }
}

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context
) => {
  Sentry.captureRequestError(err, request, context);

  const message = err instanceof Error ? err.message : String(err);
  await emitTallerTrackPulse("SENTRY_ERROR", "CRITICAL", {
    path: request.path,
    method: request.method,
    routeType: context.routeType,
    routerKind: context.routerKind,
    message,
  });
};
