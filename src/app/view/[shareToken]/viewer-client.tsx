"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { loadCanvasData } from "@/lib/canvas/load-canvas-data";
import { Canvas } from "@/components/canvas/Canvas";
import type { CanvasDecision, CanvasSession, CanvasVariation, CanvasZone } from "@/lib/canvas/types";

type LoadedData = {
  session: CanvasSession;
  zones: CanvasZone[];
  decisions: CanvasDecision[];
  variations: CanvasVariation[];
};

export function ViewerClient({ shareToken }: { shareToken: string }) {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "error"; message: string }
    | ({ status: "ready" } & LoadedData)
  >({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();

    async function run() {
      const {
        data: { session: authSession },
      } = await supabase.auth.getSession();

      if (!authSession) {
        const { error: anonError } = await supabase.auth.signInAnonymously();
        if (anonError) {
          if (!cancelled) {
            setState({
              status: "error",
              message: "Couldn't start a viewer session. Please refresh and try again.",
            });
          }
          return;
        }
      }

      const { data: sessionId, error: redeemError } = await supabase.rpc(
        "redeem_share_token",
        { p_token: shareToken }
      );
      if (redeemError || !sessionId) {
        if (!cancelled) {
          setState({
            status: "error",
            message: "This share link is invalid or sharing has been turned off.",
          });
        }
        return;
      }

      const { session, zones, decisions, variations } = await loadCanvasData(
        supabase,
        sessionId
      );
      if (!session) {
        if (!cancelled) {
          setState({ status: "error", message: "This session is no longer available." });
        }
        return;
      }

      if (!cancelled) {
        setState({ status: "ready", session, zones, decisions, variations });
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [shareToken]);

  if (state.status === "loading") {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-muted-text">Loading...</p>
      </main>
    );
  }

  if (state.status === "error") {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <p className="max-w-sm text-center text-sm text-cut">{state.message}</p>
      </main>
    );
  }

  return (
    <Canvas
      session={state.session}
      initialZones={state.zones}
      initialDecisions={state.decisions}
      variations={state.variations}
      readOnly
    />
  );
}
