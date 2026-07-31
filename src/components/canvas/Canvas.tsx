"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import type { ExampleContentBlock, ZoneTagValue } from "@/lib/supabase/types";
import type { CanvasDecision, CanvasSession, CanvasVariation, CanvasZone } from "@/lib/canvas/types";
import { loadCanvasData } from "@/lib/canvas/load-canvas-data";
import { saveAsTemplate } from "@/app/dashboard/actions";
import { TAG_LABELS } from "@/lib/canvas/tag-colors";
import { ZoneCard } from "./ZoneCard";
import { PanelRow } from "./PanelRow";
import { SelectRow, type SelectRowOption } from "./SelectRow";
import { CapTracker } from "./CapTracker";
import { VariationTabs } from "./VariationTabs";

const ALL_TAGS: ZoneTagValue[] = ["above", "lower", "dupe", "cut"];

function zoneTagOptions(zone: CanvasZone): SelectRowOption[] {
  return ALL_TAGS.filter((t) => zone.allowedTags.includes(t)).map((t) => ({
    value: t,
    label: TAG_LABELS[t],
    colorToken: t,
    isCutEquivalent: t === "cut",
  }));
}

function decisionOptions(decision: CanvasDecision): SelectRowOption[] {
  return decision.options.map((o) => ({
    value: o.value,
    label: o.label,
    colorToken: o.color_token,
    isCutEquivalent: o.is_cut_equivalent,
  }));
}

export function Canvas({
  session,
  initialZones,
  initialDecisions,
  variations,
  currentUserId,
  readOnly,
  presenterName,
}: {
  session: CanvasSession;
  initialZones: CanvasZone[];
  initialDecisions: CanvasDecision[];
  variations: CanvasVariation[];
  currentUserId?: string;
  readOnly?: boolean;
  presenterName?: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [zones, setZones] = useState(initialZones);
  const [decisions, setDecisions] = useState(initialDecisions);
  const [aboveFoldCap, setAboveFoldCap] = useState(session.aboveFoldCap);
  const [activeVariationId, setActiveVariationId] = useState<string | null>(
    variations[0]?.id ?? null
  );
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [copyFlash, setCopyFlash] = useState(false);
  const [sharing, setSharing] = useState({
    enabled: session.sharingEnabled,
    token: session.shareToken,
  });
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [shareCopyFlash, setShareCopyFlash] = useState(false);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [templateTitle, setTemplateTitle] = useState(`${session.title} template`);
  const [remoteCursor, setRemoteCursor] = useState<{
    xPct: number;
    yPct: number;
    name: string;
  } | null>(null);
  const debounceTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const cursorChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastCursorSendRef = useRef(0);

  // Read-only viewers stay in sync with Clint's edits via Postgres Changes -
  // simplest-correct approach at this scale: refetch everything on any
  // change rather than hand-patching individual rows. zone_tags has no
  // session_id column to filter on directly, so that subscription is
  // unfiltered and relies entirely on RLS (the "viewer read granted" policy)
  // to scope which rows this viewer's grant actually lets through.
  useEffect(() => {
    if (!readOnly) return;

    async function refetch() {
      const { zones: z, decisions: d } = await loadCanvasData(supabase, session.id);
      setZones(z);
      setDecisions(d);
    }

    const channel = supabase
      .channel(`session-sync:${session.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "zones", filter: `session_id=eq.${session.id}` },
        refetch
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "decisions", filter: `session_id=eq.${session.id}` },
        refetch
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "zone_tags" }, refetch)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [readOnly, session.id, supabase]);

  // Live cursor: a disposable Broadcast channel, never touches Postgres.
  // The editor sends throttled {xPct,yPct} broadcasts; the viewer just
  // listens and renders a dot. CSS percentage positioning on the shared
  // relative container does the coordinate translation for free - no need
  // to know the other side's viewport size.
  useEffect(() => {
    const channel = supabase.channel(`cursor:${session.id}`, {
      config: { broadcast: { self: false } },
    });

    if (readOnly) {
      channel.on("broadcast", { event: "cursor" }, ({ payload }) => {
        setRemoteCursor(payload as { xPct: number; yPct: number; name: string });
      });
    }

    channel.subscribe();
    cursorChannelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
      cursorChannelRef.current = null;
    };
  }, [readOnly, session.id, supabase]);

  function handleCanvasMouseMove(e: MouseEvent<HTMLDivElement>) {
    if (readOnly) return;
    const now = Date.now();
    if (now - lastCursorSendRef.current < 80) return; // ~12/sec throttle
    lastCursorSendRef.current = now;

    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;

    cursorChannelRef.current?.send({
      type: "broadcast",
      event: "cursor",
      payload: { xPct, yPct, name: presenterName ?? "Presenter" },
    });
  }

  // Export includes every zone regardless of the active variation tab (a
  // single combined PDF covering all scenarios) - temporarily lift the
  // variation filter for the duration of the print, flagging zones that
  // aren't part of the variation that was actually on screen.
  useEffect(() => {
    function handleBeforePrint() {
      setIsPrinting(true);
    }
    function handleAfterPrint() {
      setIsPrinting(false);
    }
    window.addEventListener("beforeprint", handleBeforePrint);
    window.addEventListener("afterprint", handleAfterPrint);
    return () => {
      window.removeEventListener("beforeprint", handleBeforePrint);
      window.removeEventListener("afterprint", handleAfterPrint);
    };
  }, []);

  function flashSaved() {
    setSavedAt(new Date());
  }

  function reportError(context: string, error: { message: string } | null) {
    if (error) setErrorMessage(`${context}: ${error.message}`);
  }

  function debouncedWrite(key: string, run: () => Promise<void>) {
    const existing = debounceTimers.current.get(key);
    if (existing) clearTimeout(existing);
    debounceTimers.current.set(
      key,
      setTimeout(() => {
        debounceTimers.current.delete(key);
        run();
      }, 600)
    );
  }

  const coreZone = zones.find((z) => z.isCore) ?? null;

  function isInActiveVariation(z: CanvasZone) {
    return (
      z.variationIds.length === 0 ||
      (activeVariationId ? z.variationIds.includes(activeVariationId) : true)
    );
  }

  const visibleZones = zones
    .filter((z) => !z.isCore)
    .filter((z) => isPrinting || isInActiveVariation(z))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const zoneNumberMap = new Map<string, number>();
  visibleZones.forEach((z, i) => zoneNumberMap.set(z.key, i + 2));

  const aboveCount = visibleZones.filter((z) => z.tag === "above").length;

  const coreDecisions = decisions
    .filter((d) => d.parentZoneKey === null)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  async function setZoneTag(zoneKey: string, tag: ZoneTagValue) {
    const zone = zones.find((z) => z.key === zoneKey);
    if (!zone) return;

    const { error } = await supabase
      .from("zone_tags")
      .upsert({ zone_id: zone.id, tag, updated_by: currentUserId });
    reportError("Tag zone", error);
    if (error) return;

    const children = decisions.filter((d) => d.parentZoneKey === zoneKey);
    if (tag === "cut") {
      for (const child of children) {
        const cutOpt = child.options.find((o) => o.is_cut_equivalent);
        if (cutOpt && child.value !== cutOpt.value) {
          const { error: childError } = await supabase
            .from("decisions")
            .update({ value: cutOpt.value, updated_by: currentUserId })
            .eq("id", child.id);
          reportError("Lock nested decision", childError);
        }
      }
    }

    setZones((prev) => prev.map((z) => (z.key === zoneKey ? { ...z, tag } : z)));
    if (tag === "cut") {
      setDecisions((prev) =>
        prev.map((d) => {
          if (d.parentZoneKey !== zoneKey) return d;
          const cutOpt = d.options.find((o) => o.is_cut_equivalent);
          return cutOpt ? { ...d, value: cutOpt.value } : d;
        })
      );
    }
    flashSaved();
  }

  async function resetZoneTag(zoneKey: string) {
    const zone = zones.find((z) => z.key === zoneKey);
    if (!zone) return;

    const { error } = await supabase.from("zone_tags").delete().eq("zone_id", zone.id);
    reportError("Reset zone", error);
    if (error) return;

    const children = decisions.filter((d) => d.parentZoneKey === zoneKey);
    for (const child of children) {
      const { error: childError } = await supabase
        .from("decisions")
        .update({ value: null, updated_by: currentUserId })
        .eq("id", child.id);
      reportError("Reset nested decision", childError);
    }

    setZones((prev) => prev.map((z) => (z.key === zoneKey ? { ...z, tag: null } : z)));
    setDecisions((prev) =>
      prev.map((d) => (d.parentZoneKey === zoneKey ? { ...d, value: null } : d))
    );
    flashSaved();
  }

  async function setDecisionValue(decisionKey: string, value: string) {
    const decision = decisions.find((d) => d.key === decisionKey);
    if (!decision) return;

    const { error } = await supabase
      .from("decisions")
      .update({ value, updated_by: currentUserId })
      .eq("id", decision.id);
    reportError("Set decision", error);
    if (error) return;

    setDecisions((prev) =>
      prev.map((d) => (d.key === decisionKey ? { ...d, value } : d))
    );
    flashSaved();
  }

  async function resetDecisionValue(decisionKey: string) {
    const decision = decisions.find((d) => d.key === decisionKey);
    if (!decision) return;

    const { error } = await supabase
      .from("decisions")
      .update({ value: null, updated_by: currentUserId })
      .eq("id", decision.id);
    reportError("Reset decision", error);
    if (error) return;

    setDecisions((prev) =>
      prev.map((d) => (d.key === decisionKey ? { ...d, value: null } : d))
    );
    flashSaved();
  }

  function updateZoneTitle(zoneKey: string, title: string) {
    setZones((prev) => prev.map((z) => (z.key === zoneKey ? { ...z, title } : z)));
    const zone = zones.find((z) => z.key === zoneKey);
    if (!zone) return;
    debouncedWrite(`title:${zone.id}`, async () => {
      const { error } = await supabase.from("zones").update({ title }).eq("id", zone.id);
      reportError("Save title", error);
      if (!error) flashSaved();
    });
  }

  function updateZoneDescription(zoneKey: string, description: string) {
    setZones((prev) => prev.map((z) => (z.key === zoneKey ? { ...z, description } : z)));
    const zone = zones.find((z) => z.key === zoneKey);
    if (!zone) return;
    debouncedWrite(`description:${zone.id}`, async () => {
      const { error } = await supabase.from("zones").update({ description }).eq("id", zone.id);
      reportError("Save description", error);
      if (!error) flashSaved();
    });
  }

  function updateZoneExampleContent(zoneKey: string, exampleContent: ExampleContentBlock[]) {
    setZones((prev) => prev.map((z) => (z.key === zoneKey ? { ...z, exampleContent } : z)));
    const zone = zones.find((z) => z.key === zoneKey);
    if (!zone) return;
    debouncedWrite(`content:${zone.id}`, async () => {
      const { error } = await supabase
        .from("zones")
        .update({ example_content: exampleContent })
        .eq("id", zone.id);
      reportError("Save content", error);
      if (!error) flashSaved();
    });
  }

  async function addZone() {
    const key = `custom${Date.now()}`;
    const nonCoreCount = zones.filter((z) => !z.isCore).length;
    const { data: inserted, error } = await supabase
      .from("zones")
      .insert({
        session_id: session.id,
        key,
        title: "New zone",
        description: "Click Edit mode to describe this zone.",
        zone_type: "custom",
        sort_order: nonCoreCount,
        template_sort_order: nonCoreCount,
        is_core: false,
        allowed_tags: ["above", "lower", "dupe", "cut"],
        example_content: [],
      })
      .select()
      .single();
    reportError("Add zone", error);
    if (error || !inserted) return;

    setZones((prev) => [
      ...prev,
      {
        id: inserted.id,
        key: inserted.key,
        title: inserted.title,
        description: inserted.description,
        zoneType: "custom",
        sortOrder: inserted.sort_order,
        templateSortOrder: inserted.template_sort_order,
        isCore: false,
        allowedTags: inserted.allowed_tags,
        exampleContent: inserted.example_content,
        tag: null,
        variationIds: [],
      },
    ]);
    setEditMode(true);
    flashSaved();
  }

  async function deleteZone(zoneKey: string) {
    const zone = zones.find((z) => z.key === zoneKey);
    if (!zone) return;
    if (!window.confirm(`Delete "${zone.title}"? This cannot be undone.`)) return;

    const { error } = await supabase.from("zones").delete().eq("id", zone.id);
    reportError("Delete zone", error);
    if (error) return;

    setZones((prev) => prev.filter((z) => z.key !== zoneKey));
    setDecisions((prev) => prev.filter((d) => d.parentZoneKey !== zoneKey));
    flashSaved();
  }

  async function resetSession() {
    if (
      !window.confirm(
        "Clear all tagging decisions and any custom zones, and start this session fresh? This cannot be undone."
      )
    )
      return;

    const customZoneIds = zones.filter((z) => z.zoneType === "custom").map((z) => z.id);
    const builtinZones = zones.filter((z) => z.zoneType === "builtin");

    const results = await Promise.all([
      supabase.from("zone_tags").delete().in(
        "zone_id",
        zones.map((z) => z.id)
      ),
      supabase.from("decisions").update({ value: null }).eq("session_id", session.id),
      customZoneIds.length
        ? supabase.from("zones").delete().in("id", customZoneIds)
        : Promise.resolve({ error: null }),
      ...builtinZones.map((z) =>
        supabase.from("zones").update({ sort_order: z.templateSortOrder }).eq("id", z.id)
      ),
    ]);
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      reportError("Reset session", failed.error);
      return;
    }

    setZones(
      builtinZones.map((z) => ({ ...z, tag: null, sortOrder: z.templateSortOrder }))
    );
    setDecisions((prev) => prev.map((d) => ({ ...d, value: null })));
    flashSaved();
  }

  function buildDecisionLogText() {
    const screenZones = zones
      .filter((z) => !z.isCore)
      .filter(isInActiveVariation)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const screenAboveCount = screenZones.filter((z) => z.tag === "above").length;

    let text = "PDP Decision Log\n\n";
    screenZones.forEach((zone) => {
      text += `${zone.title}: ${zone.tag ? TAG_LABELS[zone.tag] : "Not yet decided"}\n`;
    });
    text += `\nAbove-the-fold count: ${screenAboveCount} / ${aboveFoldCap}`;
    if (screenAboveCount > aboveFoldCap) {
      text += "  (OVER CAP - room forced this through, revisit)";
    }

    text += "\n\nZone 1 decisions:\n";
    coreDecisions.forEach((d) => {
      const opt = d.options.find((o) => o.value === d.value);
      text += `${d.label}: ${opt ? opt.label : "Not yet decided"}\n`;
    });

    screenZones
      .filter((zone) => decisions.some((d) => d.parentZoneKey === zone.key))
      .forEach((zone) => {
        text += `\n${zone.title} sub-decisions:\n`;
        decisions
          .filter((d) => d.parentZoneKey === zone.key)
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .forEach((d) => {
            const opt = d.options.find((o) => o.value === d.value);
            text += `${d.label}: ${opt ? opt.label : "Not yet decided"}\n`;
          });
      });

    return text;
  }

  async function copyDecisionLog() {
    try {
      await navigator.clipboard.writeText(buildDecisionLogText());
      setCopyFlash(true);
      setTimeout(() => setCopyFlash(false), 1200);
    } catch {
      reportError("Copy decision log", { message: "Clipboard write failed" });
    }
  }

  async function updateAboveFoldCap(nextCap: number) {
    setAboveFoldCap(nextCap);
    const { error } = await supabase
      .from("sessions")
      .update({ above_fold_cap: nextCap })
      .eq("id", session.id);
    reportError("Update above-fold cap", error);
    if (!error) flashSaved();
  }

  async function toggleSharing() {
    const nextEnabled = !sharing.enabled;
    const { error } = await supabase
      .from("sessions")
      .update({ sharing_enabled: nextEnabled })
      .eq("id", session.id);
    reportError("Toggle sharing", error);
    if (error) return;
    setSharing((s) => ({ ...s, enabled: nextEnabled }));
    flashSaved();
  }

  async function regenerateShareLink() {
    const { data, error } = await supabase
      .from("sessions")
      .update({ share_token: crypto.randomUUID() })
      .eq("id", session.id)
      .select("share_token")
      .single();
    reportError("Regenerate share link", error);
    if (error || !data) return;
    setSharing((s) => ({ ...s, token: data.share_token }));
    flashSaved();
  }

  async function copyShareLink() {
    const url = `${window.location.origin}/view/${sharing.token}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareCopyFlash(true);
      setTimeout(() => setShareCopyFlash(false), 1200);
    } catch {
      reportError("Copy share link", { message: "Clipboard write failed" });
    }
  }

  function handleZoneDragOver(targetKey: string) {
    if (!draggedKey || draggedKey === targetKey) return;
    setZones((prev) => {
      const core = prev.filter((z) => z.isCore);
      const nonCore = [...prev.filter((z) => !z.isCore)].sort(
        (a, b) => a.sortOrder - b.sortOrder
      );
      const fromIdx = nonCore.findIndex((z) => z.key === draggedKey);
      const toIdx = nonCore.findIndex((z) => z.key === targetKey);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const reordered = [...nonCore];
      const [moved] = reordered.splice(fromIdx, 1);
      reordered.splice(toIdx, 0, moved);
      const renumbered = reordered.map((z, i) => ({ ...z, sortOrder: i }));
      return [...core, ...renumbered];
    });
  }

  async function handleZoneDragEnd() {
    setDraggedKey(null);
    const nonCore = [...zones.filter((z) => !z.isCore)].sort(
      (a, b) => a.sortOrder - b.sortOrder
    );
    const results = await Promise.all(
      nonCore.map((z, i) => supabase.from("zones").update({ sort_order: i }).eq("id", z.id))
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) reportError("Reorder zones", failed.error);
    else flashSaved();
  }

  return (
    <div
      className="relative grid grid-cols-1 gap-6 p-6 lg:grid-cols-[7fr_3fr] print:grid-cols-1 print:gap-3 print:p-0"
      onMouseMove={handleCanvasMouseMove}
    >
      {readOnly && remoteCursor ? (
        <div
          className="pointer-events-none absolute z-30 flex -translate-x-1 -translate-y-1 items-center gap-1.5"
          style={{ left: `${remoteCursor.xPct}%`, top: `${remoteCursor.yPct}%` }}
        >
          <span className="h-3 w-3 rounded-full border-2 border-white bg-dupe shadow" />
          <span className="rounded bg-dupe px-1.5 py-0.5 text-[10px] font-semibold text-white shadow">
            {remoteCursor.name}
          </span>
        </div>
      ) : null}

      <header className="col-span-full flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <h1 className="text-base font-semibold tracking-tight text-ink">
          {session.title}
        </h1>
        <div className="print:hidden">
          <VariationTabs
            variations={variations}
            activeId={activeVariationId}
            onChange={setActiveVariationId}
          />
        </div>
        <div className="flex items-center gap-3 print:hidden">
          {!readOnly ? (
            <>
              <span className="text-[10px] text-[#6b6a82]">
                {savedAt ? `Saved ${savedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Not yet saved this session"}
              </span>
              <button
                type="button"
                onClick={() => setEditMode((v) => !v)}
                title="Edit mode"
                className={`flex h-9 w-9 items-center justify-center rounded-lg border-[1.5px] ${
                  editMode ? "border-dupe bg-dupe text-white" : "border-dupe text-dupe hover:bg-dupe-bg"
                }`}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
                  <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                </svg>
              </button>
              <button
                type="button"
                onClick={copyDecisionLog}
                title="Copy decision log"
                className="flex h-9 w-9 items-center justify-center rounded-lg border-[1.5px] border-line text-ink hover:border-ink"
              >
                {copyFlash ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
                    <rect x="9" y="9" width="11" height="11" rx="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                )}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                title="Export to PDF"
                className="flex h-9 w-9 items-center justify-center rounded-lg border-[1.5px] border-line text-ink hover:border-ink"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShareMenuOpen((v) => !v)}
                  title="Share"
                  className={`flex h-9 w-9 items-center justify-center rounded-lg border-[1.5px] ${
                    sharing.enabled ? "border-above bg-above-bg text-above" : "border-line text-ink hover:border-ink"
                  }`}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
                    <circle cx="18" cy="5" r="3" />
                    <circle cx="6" cy="12" r="3" />
                    <circle cx="18" cy="19" r="3" />
                    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                  </svg>
                </button>
                {shareMenuOpen ? (
                  <div className="absolute right-0 top-11 z-20 w-72 rounded-lg border-[1.5px] border-ink bg-white p-3 text-left shadow-lg">
                    <label className="flex items-center justify-between text-xs font-semibold text-ink">
                      Sharing enabled
                      <input type="checkbox" checked={sharing.enabled} onChange={toggleSharing} />
                    </label>
                    {sharing.enabled ? (
                      <div className="mt-3 flex flex-col gap-2">
                        <div className="truncate rounded border border-line px-2 py-1.5 text-[11px] text-[#6b6a82]">
                          {typeof window !== "undefined" ? `${window.location.origin}/view/${sharing.token}` : ""}
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={copyShareLink}
                            className="flex-1 rounded-md bg-ink px-2 py-1.5 text-[11px] font-semibold text-white"
                          >
                            {shareCopyFlash ? "Copied" : "Copy link"}
                          </button>
                          <button
                            type="button"
                            onClick={regenerateShareLink}
                            className="rounded-md border border-line px-2 py-1.5 text-[11px] text-[#6b6a82] hover:border-cut hover:text-cut"
                          >
                            Regenerate
                          </button>
                        </div>
                        <p className="text-[10px] text-[#9694b0]">
                          Anyone with this link can view (read-only), no login
                          needed. Regenerating invalidates the old link.
                        </p>
                      </div>
                    ) : (
                      <p className="mt-2 text-[10px] text-[#9694b0]">
                        Off by default. Turn on to generate a read-only link.
                      </p>
                    )}
                  </div>
                ) : null}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setTemplateMenuOpen((v) => !v)}
                  title="Save as template"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border-[1.5px] border-line text-ink hover:border-ink"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
                    <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                  </svg>
                </button>
                {templateMenuOpen ? (
                  <div className="absolute right-0 top-11 z-20 w-72 rounded-lg border-[1.5px] border-ink bg-white p-3 text-left shadow-lg">
                    <p className="mb-2 text-xs font-semibold text-ink">Save as template</p>
                    <p className="mb-2 text-[10px] text-[#9694b0]">
                      Saves the zone/decision structure only (not current tag
                      values) as a reusable template any Incept staff member
                      can start a new session from.
                    </p>
                    <form action={saveAsTemplate} className="flex flex-col gap-2">
                      <input type="hidden" name="source_session_id" value={session.id} />
                      <input
                        type="text"
                        name="title"
                        required
                        value={templateTitle}
                        onChange={(e) => setTemplateTitle(e.target.value)}
                        className="rounded-md border border-line px-2 py-1.5 text-xs text-ink outline-none focus:border-ink"
                      />
                      <button
                        type="submit"
                        className="rounded-md bg-ink px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-white"
                      >
                        Save template
                      </button>
                    </form>
                  </div>
                ) : null}
              </div>

              <button
                type="button"
                onClick={resetSession}
                title="Reset session"
                className="flex h-9 w-9 items-center justify-center rounded-lg border-[1.5px] border-cut text-cut hover:bg-cut-bg"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
                  <polyline points="1 4 1 10 7 10" />
                  <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                </svg>
              </button>
            </>
          ) : null}
          <CapTracker
            count={aboveCount}
            cap={aboveFoldCap}
            onCapChange={readOnly ? undefined : updateAboveFoldCap}
          />
        </div>
      </header>

      {editMode ? (
        <div className="col-span-full rounded-md border border-dupe bg-dupe-bg px-3 py-2 text-xs font-semibold text-dupe print:hidden">
          Edit mode on - click any title, description, or example content to
          edit it directly. Drag-to-reorder is paused while editing.
        </div>
      ) : null}

      {errorMessage ? (
        <div className="col-span-full rounded-md border border-cut bg-cut-bg px-3 py-2 text-xs text-cut print:hidden">
          {errorMessage}
          <button
            type="button"
            className="ml-3 underline"
            onClick={() => setErrorMessage(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <div className={`overflow-hidden rounded-xl border-[1.5px] bg-panel ${editMode ? "border-dupe" : "border-ink"}`}>
        {coreZone ? (
          <ZoneCard
            zone={coreZone}
            displayNumber={null}
            editMode={!readOnly && editMode}
            onTitleChange={readOnly ? undefined : (title) => updateZoneTitle(coreZone.key, title)}
            onDescriptionChange={readOnly ? undefined : (description) => updateZoneDescription(coreZone.key, description)}
            onExampleContentChange={readOnly ? undefined : (blocks) => updateZoneExampleContent(coreZone.key, blocks)}
          />
        ) : null}
        {visibleZones.map((zone) => (
          <ZoneCard
            key={zone.id}
            zone={zone}
            displayNumber={zoneNumberMap.get(zone.key) ?? null}
            draggable={!editMode && !readOnly}
            isDragging={draggedKey === zone.key}
            onDragStart={() => setDraggedKey(zone.key)}
            onDragOver={(e) => {
              e.preventDefault();
              handleZoneDragOver(zone.key);
            }}
            onDragEnd={handleZoneDragEnd}
            editMode={!readOnly && editMode}
            onTitleChange={readOnly ? undefined : (title) => updateZoneTitle(zone.key, title)}
            onDescriptionChange={readOnly ? undefined : (description) => updateZoneDescription(zone.key, description)}
            onExampleContentChange={readOnly ? undefined : (blocks) => updateZoneExampleContent(zone.key, blocks)}
            hiddenOnScreen={isPrinting && !isInActiveVariation(zone)}
          />
        ))}
      </div>

      <div className="flex flex-col gap-1">
        <PanelRow title="Core content" number="z1">
          <p className="text-xs leading-relaxed text-[#6b6a82]">
            Fixed as Zone 1 by the layout - always present, not a placement
            decision. Only the sub-decisions below are open.
          </p>
        </PanelRow>

        {coreDecisions.map((decision) => (
          <PanelRow key={decision.id} title={decision.label} number="z1">
            <SelectRow
              value={decision.value}
              options={decisionOptions(decision)}
              onChange={(v) => setDecisionValue(decision.key, v)}
              onReset={() => resetDecisionValue(decision.key)}
              readOnly={readOnly}
            />
          </PanelRow>
        ))}

        {visibleZones.map((zone) => {
          const num = zoneNumberMap.get(zone.key) ?? null;
          const children = decisions
            .filter((d) => d.parentZoneKey === zone.key)
            .sort((a, b) => a.sortOrder - b.sortOrder);
          const locked = zone.tag === "cut";

          return (
            <div key={zone.id}>
              <PanelRow title={zone.title} number={num ? `z${num}` : null}>
                <div className="flex items-center gap-1.5">
                  <div className="flex-1">
                    <SelectRow
                      value={zone.tag}
                      options={zoneTagOptions(zone)}
                      onChange={(v) => setZoneTag(zone.key, v as ZoneTagValue)}
                      onReset={() => resetZoneTag(zone.key)}
                      readOnly={readOnly}
                    />
                  </div>
                  {zone.zoneType === "custom" && !readOnly ? (
                    <button
                      type="button"
                      title="Delete this zone"
                      onClick={() => deleteZone(zone.key)}
                      className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md border border-dashed border-line text-[#9694b0] hover:border-cut hover:bg-cut-bg hover:text-cut print:hidden"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        <line x1="10" y1="11" x2="10" y2="17" />
                        <line x1="14" y1="11" x2="14" y2="17" />
                      </svg>
                    </button>
                  ) : null}
                </div>
              </PanelRow>
              {children.map((decision) => (
                <PanelRow key={decision.id} title={`- ${decision.label}`} sub>
                  <SelectRow
                    value={decision.value}
                    options={decisionOptions(decision)}
                    onChange={(v) => setDecisionValue(decision.key, v)}
                    onReset={() => resetDecisionValue(decision.key)}
                    disabled={locked}
                    readOnly={readOnly}
                  />
                </PanelRow>
              ))}
            </div>
          );
        })}

        {!readOnly ? (
          <button
            type="button"
            onClick={addZone}
            className="mt-3 flex items-center justify-center gap-2 rounded-lg border-[1.5px] border-dashed border-line py-3 text-xs font-semibold text-[#6b6a82] hover:border-dupe hover:bg-dupe-bg hover:text-dupe print:hidden"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Add zone
          </button>
        ) : null}
      </div>
    </div>
  );
}
