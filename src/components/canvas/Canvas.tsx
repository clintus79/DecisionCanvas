"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import type { ExampleContentBlock, ZoneTagValue } from "@/lib/supabase/types";
import type { CanvasDecision, CanvasSession, CanvasVariation, CanvasZone } from "@/lib/canvas/types";
import { loadCanvasData } from "@/lib/canvas/load-canvas-data";
import { saveAsTemplate } from "@/app/(workspace)/dashboard/actions";
import { TAG_LABELS } from "@/lib/canvas/tag-colors";
import { ZoneCard } from "./ZoneCard";
import { CoreZoneCard } from "./CoreZoneCard";
import { PanelRow } from "./PanelRow";
import { SelectRow, type SelectRowOption } from "./SelectRow";
import { CapTracker } from "./CapTracker";
import { VariationTabs } from "./VariationTabs";
import { CommentsPanel, type ZoneComment } from "./CommentsPanel";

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
  titleParts,
  initialZones,
  initialDecisions,
  variations,
  currentUserId,
  readOnly,
  presenterName,
}: {
  session: CanvasSession;
  /** "<Client Name> | <Page title> (Page <N>)" - falls back to session.title
   * alone (e.g. for the read-only viewer, or a template with no project). */
  titleParts?: {
    clientName: string | null;
    projectName: string | null;
    title: string;
    pageNumber: string | null;
  };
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
  const dragStartOrderRef = useRef<{ id: string; sortOrder: number }[] | null>(null);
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
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [templateTitle, setTemplateTitle] = useState(`${session.title} template`);
  const [drawerTab, setDrawerTab] = useState<"decisions" | "comments" | null>(
    "decisions"
  );
  const [comments, setComments] = useState<ZoneComment[]>([]);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [scrollToZoneKey, setScrollToZoneKey] = useState<string | null>(null);
  const [remoteCursor, setRemoteCursor] = useState<{
    xPct: number;
    yPct: number;
    name: string;
  } | null>(null);
  const debounceTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const cursorChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastCursorSendRef = useRef(0);
  // Exposed via data-realtime-status on <main> below so e2e tests can wait
  // for the actual subscription ack instead of guessing at a timeout - see
  // tests/e2e/realtime.spec.ts. Not used by any product behavior.
  const [realtimeStatus, setRealtimeStatus] = useState<
    "idle" | "subscribed" | "error"
  >("idle");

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
      .subscribe((status) => {
        if (status === "SUBSCRIBED") setRealtimeStatus("subscribed");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setRealtimeStatus("error");
      });

    return () => {
      supabase.removeChannel(channel);
      setRealtimeStatus("idle");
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

  // Comments are an internal working-notes tool - never fetched/shown for
  // the read-only viewer (no UI surfaces them there either).
  useEffect(() => {
    if (readOnly) return;
    let cancelled = false;
    const zoneIds = zones.map((z) => z.id);
    if (zoneIds.length === 0) return;

    supabase
      .from("zone_comments")
      .select("id, zone_id, author_id, body, resolved, created_at, profiles(name, email)")
      .in("zone_id", zoneIds)
      .order("created_at", { ascending: true })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error("load comments:", error.message);
          return;
        }
        setComments(
          (data ?? []).map((c) => ({
            id: c.id,
            zoneId: c.zone_id,
            authorName: c.profiles?.name ?? c.profiles?.email ?? "Someone",
            body: c.body,
            resolved: c.resolved,
            createdAt: c.created_at,
          }))
        );
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly]);

  function setCommentDraft(zoneId: string, value: string) {
    setCommentDrafts((prev) => ({ ...prev, [zoneId]: value }));
  }

  async function postComment(zoneId: string) {
    const body = (commentDrafts[zoneId] ?? "").trim();
    if (!body) return;
    const { data, error } = await supabase
      .from("zone_comments")
      .insert({ zone_id: zoneId, author_id: currentUserId, body })
      .select("id, zone_id, author_id, body, resolved, created_at, profiles(name, email)")
      .single();
    if (error || !data) {
      reportError("Post comment", error);
      return;
    }
    setComments((prev) => [
      ...prev,
      {
        id: data.id,
        zoneId: data.zone_id,
        authorName: data.profiles?.name ?? data.profiles?.email ?? "You",
        body: data.body,
        resolved: data.resolved,
        createdAt: data.created_at,
      },
    ]);
    setCommentDraft(zoneId, "");
  }

  async function toggleCommentResolved(comment: ZoneComment) {
    const nextResolved = !comment.resolved;
    const { error } = await supabase
      .from("zone_comments")
      .update({ resolved: nextResolved })
      .eq("id", comment.id);
    if (error) {
      reportError("Toggle comment resolved", error);
      return;
    }
    setComments((prev) =>
      prev.map((c) => (c.id === comment.id ? { ...c, resolved: nextResolved } : c))
    );
  }

  async function deleteComment(commentId: string) {
    if (!window.confirm("Delete this comment?")) return;
    const { error } = await supabase.from("zone_comments").delete().eq("id", commentId);
    if (error) {
      reportError("Delete comment", error);
      return;
    }
    setComments((prev) => prev.filter((c) => c.id !== commentId));
  }

  function openCommentsForZone(zoneKey: string) {
    setDrawerTab("comments");
    setScrollToZoneKey(zoneKey);
  }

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

  // Undo covers the discrete, high-stakes actions (tagging, decisions,
  // add/delete zone, reorder) - not continuous text edits (title/description/
  // example content), which are debounced free-text and don't have a clean
  // single "previous value" to snap back to. A ref (not state) backs the
  // stack itself so pushes don't re-render; undoAvailable is the thin bit of
  // state the UI needs to show/enable the button.
  const undoStackRef = useRef<{ label: string; run: () => Promise<void> }[]>([]);
  const isUndoingRef = useRef(false);
  const [undoAvailable, setUndoAvailable] = useState(false);

  function pushUndo(label: string, run: () => Promise<void>) {
    if (isUndoingRef.current) return;
    undoStackRef.current.push({ label, run });
    if (undoStackRef.current.length > 50) undoStackRef.current.shift();
    setUndoAvailable(true);
  }

  async function undo() {
    if (isUndoingRef.current) return;
    const entry = undoStackRef.current.pop();
    setUndoAvailable(undoStackRef.current.length > 0);
    if (!entry) return;
    isUndoingRef.current = true;
    try {
      await entry.run();
      flashSaved();
    } catch (err) {
      reportError(`Undo "${entry.label}"`, err instanceof Error ? err : { message: String(err) });
    } finally {
      isUndoingRef.current = false;
    }
  }

  const undoRef = useRef(undo);
  useEffect(() => {
    undoRef.current = undo;
  });

  useEffect(() => {
    if (readOnly) return;
    function onKeyDown(e: KeyboardEvent) {
      const isUndoCombo = (e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z";
      if (isUndoCombo) {
        e.preventDefault();
        undoRef.current();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [readOnly]);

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

  const commentCounts = new Map<string, number>();
  comments.forEach((c) => {
    if (!c.resolved) commentCounts.set(c.zoneId, (commentCounts.get(c.zoneId) ?? 0) + 1);
  });

  const coreDecisions = decisions
    .filter((d) => d.parentZoneKey === null)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  // Shared by setZoneTag/resetZoneTag: pushes an undo entry that restores a
  // zone's tag and its cut-locked children's decision values to whatever
  // they were immediately before this call.
  function pushZoneTagUndo(
    label: string,
    zone: CanvasZone,
    prevTag: ZoneTagValue | null,
    prevChildren: { id: string; value: string | null }[]
  ) {
    pushUndo(label, async () => {
      if (prevTag === null) {
        await supabase.from("zone_tags").delete().eq("zone_id", zone.id);
      } else {
        await supabase
          .from("zone_tags")
          .upsert({ zone_id: zone.id, tag: prevTag, updated_by: currentUserId });
      }
      for (const child of prevChildren) {
        await supabase
          .from("decisions")
          .update({ value: child.value, updated_by: currentUserId })
          .eq("id", child.id);
      }
      setZones((prev) => prev.map((z) => (z.key === zone.key ? { ...z, tag: prevTag } : z)));
      setDecisions((prev) =>
        prev.map((d) => {
          const match = prevChildren.find((c) => c.id === d.id);
          return match ? { ...d, value: match.value } : d;
        })
      );
    });
  }

  async function setZoneTag(zoneKey: string, tag: ZoneTagValue) {
    const zone = zones.find((z) => z.key === zoneKey);
    if (!zone) return;
    const prevTag = zone.tag;
    const prevChildren = decisions
      .filter((d) => d.parentZoneKey === zoneKey)
      .map((d) => ({ id: d.id, value: d.value }));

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
    pushZoneTagUndo(`Tag "${zone.title}"`, zone, prevTag, prevChildren);
  }

  async function resetZoneTag(zoneKey: string) {
    const zone = zones.find((z) => z.key === zoneKey);
    if (!zone) return;
    const prevTag = zone.tag;
    const prevChildren = decisions
      .filter((d) => d.parentZoneKey === zoneKey)
      .map((d) => ({ id: d.id, value: d.value }));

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
    pushZoneTagUndo(`Reset "${zone.title}"`, zone, prevTag, prevChildren);
  }

  function pushDecisionValueUndo(label: string, decisionKey: string, prevValue: string | null, decisionId: string) {
    pushUndo(label, async () => {
      await supabase
        .from("decisions")
        .update({ value: prevValue, updated_by: currentUserId })
        .eq("id", decisionId);
      setDecisions((prev) =>
        prev.map((d) => (d.key === decisionKey ? { ...d, value: prevValue } : d))
      );
    });
  }

  async function setDecisionValue(decisionKey: string, value: string) {
    const decision = decisions.find((d) => d.key === decisionKey);
    if (!decision) return;
    const prevValue = decision.value;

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
    pushDecisionValueUndo(`Set "${decision.label}"`, decisionKey, prevValue, decision.id);
  }

  async function resetDecisionValue(decisionKey: string) {
    const decision = decisions.find((d) => d.key === decisionKey);
    if (!decision) return;
    const prevValue = decision.value;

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
    pushDecisionValueUndo(`Reset "${decision.label}"`, decisionKey, prevValue, decision.id);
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
    const key = `custom${crypto.randomUUID()}`;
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
    pushUndo("Add zone", async () => {
      await supabase.from("zones").delete().eq("id", inserted.id);
      setZones((prev) => prev.filter((z) => z.key !== key));
      setDecisions((prev) => prev.filter((d) => d.parentZoneKey !== key));
    });
  }

  async function deleteZone(zoneKey: string) {
    const zone = zones.find((z) => z.key === zoneKey);
    if (!zone) return;
    if (!window.confirm(`Delete "${zone.title}"? You can undo with Cmd/Ctrl+Z right after.`)) return;
    const zoneSnapshot = zone;
    const childDecisions = decisions.filter((d) => d.parentZoneKey === zoneKey);

    const { error } = await supabase.from("zones").delete().eq("id", zone.id);
    reportError("Delete zone", error);
    if (error) return;

    setZones((prev) => prev.filter((z) => z.key !== zoneKey));
    setDecisions((prev) => prev.filter((d) => d.parentZoneKey !== zoneKey));
    flashSaved();
    pushUndo(`Delete "${zone.title}"`, async () => {
      const { error: insertError } = await supabase.from("zones").insert({
        id: zoneSnapshot.id,
        session_id: session.id,
        key: zoneSnapshot.key,
        title: zoneSnapshot.title,
        description: zoneSnapshot.description,
        zone_type: zoneSnapshot.zoneType,
        sort_order: zoneSnapshot.sortOrder,
        template_sort_order: zoneSnapshot.templateSortOrder,
        is_core: zoneSnapshot.isCore,
        allowed_tags: zoneSnapshot.allowedTags,
        example_content: zoneSnapshot.exampleContent,
      });
      if (insertError) {
        reportError("Undo delete zone", insertError);
        return;
      }
      if (zoneSnapshot.tag) {
        await supabase
          .from("zone_tags")
          .upsert({ zone_id: zoneSnapshot.id, tag: zoneSnapshot.tag, updated_by: currentUserId });
      }
      setZones((prev) => [...prev, zoneSnapshot]);
      setDecisions((prev) => [...prev, ...childDecisions]);
    });
  }

  async function resetSession() {
    if (
      !window.confirm(
        "Clear all tagging decisions and any custom zones, and start this page fresh? This cannot be undone."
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
      reportError("Reset page", failed.error);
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
    const prevOrder = dragStartOrderRef.current;
    dragStartOrderRef.current = null;
    const nonCore = [...zones.filter((z) => !z.isCore)].sort(
      (a, b) => a.sortOrder - b.sortOrder
    );
    const results = await Promise.all(
      nonCore.map((z, i) => supabase.from("zones").update({ sort_order: i }).eq("id", z.id))
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      reportError("Reorder zones", failed.error);
      return;
    }
    flashSaved();
    if (!prevOrder) return;
    pushUndo("Reorder zones", async () => {
      await Promise.all(
        prevOrder.map((z) => supabase.from("zones").update({ sort_order: z.sortOrder }).eq("id", z.id))
      );
      setZones((prev) => {
        const core = prev.filter((z) => z.isCore);
        const restored = prevOrder.map((o) => {
          const existing = prev.find((z) => z.id === o.id)!;
          return { ...existing, sortOrder: o.sortOrder };
        });
        return [...core, ...restored];
      });
    });
  }

  return (
    <>
      <header
        className="sticky top-0 z-40 flex w-full flex-wrap items-center justify-between gap-3 bg-white px-8 py-4 print:static print:px-0 print:shadow-none"
        style={{
          boxShadow:
            "0 4px 35px 0 rgba(0, 0, 0, 0.10), 0 7px 22px -4px rgba(0, 0, 0, 0.03)",
        }}
      >
        <h1 className="flex items-center gap-1.5 tracking-tight text-ink">
          {titleParts?.clientName ? (
            <>
              <span className="text-base font-bold">{titleParts.clientName}</span>
              {titleParts.projectName ? (
                <>
                  <span className="px-1 text-sm font-normal text-line-soft">/</span>
                  <span className="inline-flex items-center gap-1 text-sm font-normal">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 flex-shrink-0 text-[#ec536f]">
                      <path d="M3 6.5a1.5 1.5 0 0 1 1.5-1.5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5v-11Z" />
                    </svg>
                    {titleParts.projectName}
                  </span>
                </>
              ) : null}
              <span className="px-1 text-sm font-normal text-line-soft">/</span>
              <span className="inline-flex items-center gap-1 text-sm font-normal">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" style={{ height: "14px", width: "14px" }} className="flex-shrink-0 text-muted-text">
                  <path d="M6 3.5a1 1 0 0 1 1-1h6.5L18 6.75V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3.5Z" />
                  <path d="M13.5 2.5V7H18" />
                </svg>
                {titleParts.pageNumber ? (
                  <span className="text-muted-text">{titleParts.pageNumber}</span>
                ) : null}
                {titleParts.title}
              </span>
            </>
          ) : (
            <span className="text-base font-semibold">
              {titleParts?.title ?? session.title}
            </span>
          )}
        </h1>
        <div className="flex items-center gap-3 print:hidden">
          {!readOnly ? (
            <>
              <span className="text-[10px] text-muted-text">
                {savedAt ? `Saved ${savedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Not yet saved this page"}
              </span>
              <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={undo}
                disabled={!undoAvailable}
                title="Undo (⌘Z)"
                aria-label="Undo"
                className="flex h-9 w-9 items-center justify-center rounded-lg border-[1.5px] border-line text-ink hover:border-ink disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:border-line"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
                  <path d="M9 14 4 9l5-5" />
                  <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setEditMode((v) => !v)}
                title="Edit mode"
                aria-label="Edit mode"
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
                onClick={() =>
                  setDrawerTab((t) => (t === "decisions" ? null : "decisions"))
                }
                title="Decisions panel"
                aria-label="Decisions panel"
                className={`flex h-9 w-9 items-center justify-center rounded-lg border-[1.5px] ${
                  drawerTab === "decisions"
                    ? "border-ink bg-ink text-white"
                    : "border-line text-ink hover:border-ink"
                }`}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <line x1="14" y1="4" x2="14" y2="20" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() =>
                  setDrawerTab((t) => (t === "comments" ? null : "comments"))
                }
                title="Comments"
                aria-label="Comments"
                className={`flex h-9 w-9 items-center justify-center rounded-lg border-[1.5px] ${
                  drawerTab === "comments"
                    ? "border-dupe bg-dupe text-white"
                    : "border-line text-ink hover:border-ink"
                }`}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                </svg>
              </button>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShareMenuOpen((v) => !v)}
                  title="Share"
                  aria-label="Share"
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
                        <div className="truncate rounded border border-line px-2 py-1.5 text-[11px] text-muted-text">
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
                            className="rounded-md border border-line px-2 py-1.5 text-[11px] text-muted-text hover:border-cut hover:text-cut"
                          >
                            Regenerate
                          </button>
                        </div>
                        <p className="text-[10px] text-muted-text">
                          Anyone with this link can view (read-only), no login
                          needed. Regenerating invalidates the old link.
                        </p>
                      </div>
                    ) : (
                      <p className="mt-2 text-[10px] text-muted-text">
                        Off by default. Turn on to generate a read-only link.
                      </p>
                    )}
                  </div>
                ) : null}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMoreMenuOpen((v) => !v)}
                  title="More actions"
                  aria-label="More actions"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border-[1.5px] border-line text-ink hover:border-ink"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
                    <line x1="4" y1="7" x2="20" y2="7" />
                    <line x1="4" y1="12" x2="20" y2="12" />
                    <line x1="4" y1="17" x2="20" y2="17" />
                  </svg>
                </button>
                {moreMenuOpen ? (
                  <div className="absolute right-0 top-11 z-20 w-56 rounded-lg border-[1.5px] border-ink bg-white p-1.5 text-left shadow-lg">
                    <button
                      type="button"
                      onClick={() => {
                        copyDecisionLog();
                        setMoreMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 flex-shrink-0">
                        <rect x="9" y="9" width="11" height="11" rx="2" />
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                      {copyFlash ? "Copied!" : "Copy decision log"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        window.print();
                        setMoreMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 flex-shrink-0">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="7 10 12 15 17 10" />
                        <line x1="12" y1="15" x2="12" y2="3" />
                      </svg>
                      Export to PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setTemplateMenuOpen(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 flex-shrink-0">
                        <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                      </svg>
                      Save as template
                    </button>
                    <div className="my-1 border-t border-line-soft" />
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        resetSession();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-medium text-cut hover:bg-cut-bg"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 flex-shrink-0">
                        <polyline points="1 4 1 10 7 10" />
                        <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                      </svg>
                      Reset page
                    </button>
                  </div>
                ) : null}

                {templateMenuOpen ? (
                  <div className="absolute right-0 top-11 z-20 w-72 rounded-lg border-[1.5px] border-ink bg-white p-3 text-left shadow-lg">
                    <p className="mb-2 text-xs font-semibold text-ink">Save as template</p>
                    <p className="mb-2 text-[10px] text-muted-text">
                      Saves the zone/decision structure only (not current tag
                      values) as a reusable template any NeuroDesign staff member
                      can start a new page from.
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
              </div>
            </>
          ) : null}
          <CapTracker
            count={aboveCount}
            cap={aboveFoldCap}
            onCapChange={readOnly ? undefined : updateAboveFoldCap}
          />
        </div>
      </header>

      <main data-realtime-status={readOnly ? realtimeStatus : undefined}>
      {editMode ? (
        <div className="mx-8 mt-8 rounded-md border border-dupe bg-dupe-bg px-3 py-2 text-xs font-semibold text-dupe print:hidden">
          Edit mode on - click any title, description, or example content to
          edit it directly. Drag-to-reorder is paused while editing.
        </div>
      ) : null}

      {errorMessage ? (
        <div className="mx-8 mt-8 rounded-md border border-cut bg-cut-bg px-3 py-2 text-xs text-cut print:hidden">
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

      <div
        className="relative flex gap-3 px-8 pb-6 pt-8 print:block print:gap-3 print:p-0"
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

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="print:hidden">
          <VariationTabs
            variations={variations}
            activeId={activeVariationId}
            onChange={setActiveVariationId}
          />
        </div>
        <div
          className="overflow-hidden rounded-xl bg-panel"
          style={{
            boxShadow:
              "0 4px 35px 0 rgba(0, 0, 0, 0.10), 0 7px 22px -4px rgba(0, 0, 0, 0.03)",
          }}
        >
        {coreZone ? (
          <CoreZoneCard
            zone={coreZone}
            coreDecisions={coreDecisions}
            editMode={!readOnly && editMode}
            onTitleChange={readOnly ? undefined : (title) => updateZoneTitle(coreZone.key, title)}
            onExampleContentChange={readOnly ? undefined : (blocks) => updateZoneExampleContent(coreZone.key, blocks)}
            commentCount={commentCounts.get(coreZone.id) ?? 0}
            onOpenComments={readOnly ? undefined : () => openCommentsForZone(coreZone.key)}
          />
        ) : null}
        {visibleZones.map((zone) => (
          <ZoneCard
            key={zone.id}
            zone={zone}
            displayNumber={zoneNumberMap.get(zone.key) ?? null}
            draggable={!editMode && !readOnly}
            isDragging={draggedKey === zone.key}
            onDragStart={() => {
              setDraggedKey(zone.key);
              dragStartOrderRef.current = zones
                .filter((z) => !z.isCore)
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((z) => ({ id: z.id, sortOrder: z.sortOrder }));
            }}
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
            commentCount={commentCounts.get(zone.id) ?? 0}
            onOpenComments={readOnly ? undefined : () => openCommentsForZone(zone.key)}
          />
        ))}
        </div>

        {!readOnly ? (
          <button
            type="button"
            onClick={addZone}
            className="flex items-center justify-center gap-2 rounded-lg border-[1.5px] border-dashed border-line py-3 text-xs font-semibold text-muted-text hover:border-dupe hover:bg-dupe-bg hover:text-dupe print:hidden"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Add zone
          </button>
        ) : null}
      </div>

      {!readOnly ? (
        <button
          type="button"
          onClick={() => setDrawerTab((t) => (t ? null : "decisions"))}
          title={drawerTab ? "Collapse panel" : "Expand panel"}
          aria-label={drawerTab ? "Collapse panel" : "Expand panel"}
          className="flex h-8 w-5 flex-shrink-0 items-center justify-center self-start rounded-md border border-line bg-white text-muted-text hover:border-ink hover:text-ink print:hidden"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={`h-3.5 w-3.5 transition-transform ${drawerTab ? "" : "rotate-180"}`}>
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>
      ) : null}

      <div
        className={`flex flex-col overflow-hidden transition-all duration-300 print:!block print:!w-full print:overflow-visible ${
          drawerTab ? "w-96" : "w-0"
        }`}
      >
        <div className="flex w-96 flex-1 flex-col gap-1">
        {!readOnly ? (
          <div className="mb-2 flex gap-1.5 print:hidden">
            <button
              type="button"
              onClick={() => setDrawerTab("decisions")}
              className={`flex-1 rounded-md border px-3 py-1.5 text-xs font-semibold ${
                drawerTab === "decisions"
                  ? "border-ink bg-ink text-white"
                  : "border-line text-muted-text hover:border-ink hover:text-ink"
              }`}
            >
              Decisions
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab("comments")}
              className={`flex-1 rounded-md border px-3 py-1.5 text-xs font-semibold ${
                drawerTab === "comments"
                  ? "border-dupe bg-dupe text-white"
                  : "border-line text-muted-text hover:border-dupe hover:text-dupe"
              }`}
            >
              Comments
            </button>
          </div>
        ) : null}

        {drawerTab === "comments" ? (
          <CommentsPanel
            zones={zones}
            zoneNumberMap={zoneNumberMap}
            comments={comments}
            drafts={commentDrafts}
            onDraftChange={setCommentDraft}
            onPost={postComment}
            onToggleResolved={toggleCommentResolved}
            onDelete={deleteComment}
            scrollToZoneKey={scrollToZoneKey}
          />
        ) : (
      <div className="flex flex-col gap-1">
        <PanelRow title="Core content" number="z1">
          <p className="text-xs leading-relaxed text-muted-text">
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
              ariaLabel={decision.label}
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
                      ariaLabel={`${zone.title} placement`}
                    />
                  </div>
                  {zone.zoneType === "custom" && !readOnly ? (
                    <button
                      type="button"
                      title="Delete this zone"
                      aria-label="Delete this zone"
                      onClick={() => deleteZone(zone.key)}
                      className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md border border-dashed border-line text-muted-text hover:border-cut hover:bg-cut-bg hover:text-cut print:hidden"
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
                    ariaLabel={decision.label}
                  />
                </PanelRow>
              ))}
            </div>
          );
        })}
      </div>
        )}
        </div>
      </div>
      </div>
      </main>
    </>
  );
}
