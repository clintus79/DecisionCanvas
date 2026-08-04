"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { NavClient, NavPage } from "@/lib/canvas/load-nav-tree";
import {
  archiveClient,
  archiveProject,
  renamePage,
  archivePage,
  reorderProjects,
  reorderPages,
  movePageToParent,
} from "@/app/(workspace)/tree-actions";
import { exitClientWorkspace } from "@/app/(workspace)/client-scope-actions";

// Project rows start at PROJECT_INDENT. Top-level page numbers sit just past
// that (PAGE_INDENT) - close to the folder icon, not pushed out to line up
// with the name text, which read as a large empty gutter. Deeper nesting is
// handled structurally (each level is a real nested DOM wrapper with its own
// marginLeft + border-left "trunk"), not by computing an absolute pixel
// offset per depth, so a tree line's height always matches its subtree
// automatically regardless of how deep it goes.
const PROJECT_INDENT = 16;
const PROJECT_ICON_SIZE = 18; // 20% up from the previous 15px
const PAGE_INDENT = PROJECT_INDENT + 6;
const CHILD_INDENT = 25; // trunk position, offset from the parent's own number - kept generous so a nested trunk reads as clearly distinct from its parent's
const TICK_WIDTH = 18; // horizontal connector from trunk to a child's number
const TICK_GAP = 8; // breathing room between the tick and the number
const CHILD_ROW_INDENT = TICK_WIDTH + TICK_GAP;
// Pages can nest two levels deep (top-level "N.0" -> "N.1" -> "N.1.1"); a
// page at MAX_PAGE_DEPTH can't take on further sub-pages of its own.
const MAX_PAGE_DEPTH = 2;

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-2.5 w-2.5 flex-shrink-0 text-muted-text transition-transform"
      style={{ transform: open ? "rotate(90deg)" : "rotate(0deg)" }}
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function FolderIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ height: `${PROJECT_ICON_SIZE}px`, width: `${PROJECT_ICON_SIZE}px` }}
      className="flex-shrink-0 text-[#ec536f]"
    >
      {open ? (
        <>
          <path d="M3 8V6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h7.5A1.5 1.5 0 0 1 20 8.5" />
          <path d="M2.35 10.4A1 1 0 0 1 3.32 9h17.36a1 1 0 0 1 .97 1.24l-1.2 5A1.5 1.5 0 0 1 19 16.4H5a1.5 1.5 0 0 1-1.46-1.16l-1.2-5Z" />
        </>
      ) : (
        <path d="M3 6.5a1.5 1.5 0 0 1 1.5-1.5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5v-11Z" />
      )}
    </svg>
  );
}

function DocumentIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3 w-3 flex-shrink-0 text-muted-text"
    >
      <path d="M6 3.5a1 1 0 0 1 1-1h6.5L18 6.75V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3.5Z" />
      <path d="M13.5 2.5V7H18" />
    </svg>
  );
}

function KebabIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5">
      <circle cx="12" cy="5" r="1.75" />
      <circle cx="12" cy="12" r="1.75" />
      <circle cx="12" cy="19" r="1.75" />
    </svg>
  );
}

type MenuItem = { label: string; onClick: () => void; danger?: boolean };

function RowMenu({ items }: { items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  return (
    <div ref={ref} className="relative flex-shrink-0">
      <button
        type="button"
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="flex h-5 w-5 items-center justify-center rounded text-muted-text opacity-0 hover:bg-line-soft hover:text-ink group-hover:opacity-100"
      >
        <KebabIcon />
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 top-6 z-20 min-w-[140px] rounded-md border border-line bg-white py-1 shadow-lg">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
                item.onClick();
              }}
              className={`block w-full px-3 py-1.5 text-left text-xs hover:bg-paper ${
                item.danger ? "text-cut" : "text-ink"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function InlineRename({
  value,
  onSave,
  onCancel,
  className,
}: {
  value: string;
  onSave: (next: string) => void;
  onCancel: () => void;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <input
      autoFocus
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onClick={(e) => e.preventDefault()}
      onBlur={() => {
        if (draft.trim()) onSave(draft);
        else onCancel();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          if (draft.trim()) onSave(draft);
          else onCancel();
        }
        if (e.key === "Escape") onCancel();
      }}
      className={`min-w-0 flex-1 rounded border border-dupe bg-white px-1 py-0.5 text-ink outline-none ${className ?? ""}`}
    />
  );
}

export function NavTree({
  clients: initialClients,
  scoped,
}: {
  clients: NavClient[];
  scoped?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const activePageId = pathname?.startsWith("/pages/") ? pathname.split("/")[2] : null;

  // Sync the server-provided tree into local state (needed so drag-reorder
  // can show an optimistic order), resetting on render rather than in an
  // effect per this codebase's established set-state-in-effect avoidance.
  const [prevClients, setPrevClients] = useState(initialClients);
  const [clients, setClients] = useState(initialClients);
  if (initialClients !== prevClients) {
    setPrevClients(initialClients);
    setClients(initialClients);
  }

  const activeClientId = clients.find((c) =>
    c.projects.some((p) => containsPage(p.pages, activePageId))
  )?.id;
  const activeProjectId = clients
    .flatMap((c) => c.projects)
    .find((p) => containsPage(p.pages, activePageId))?.id;

  function containsPage(pages: NavPage[], id: string | null): boolean {
    if (!id) return false;
    return pages.some((p) => p.id === id || containsPage(p.subPages, id));
  }

  // Open/closed state is tracked explicitly (not re-derived from the active
  // page every render) so browsing to a different page never collapses
  // sections the user already expanded. Navigating only ever grows these
  // sets — it auto-expands the path to the newly active page. Pages
  // themselves aren't collapsible - sub-pages always render.
  const [openClients, setOpenClients] = useState<Set<string>>(
    () => new Set(activeClientId ? [activeClientId] : [])
  );
  const [openProjects, setOpenProjects] = useState<Set<string>>(
    () => new Set(activeProjectId ? [activeProjectId] : [])
  );
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draggedProjectId, setDraggedProjectId] = useState<string | null>(null);
  const [draggedPageId, setDraggedPageId] = useState<string | null>(null);
  const [draggedPageParentId, setDraggedPageParentId] = useState<string | null>(null);
  const [draggedPageProjectId, setDraggedPageProjectId] = useState<string | null>(null);
  // Where the dragged page currently sits relative to a hovered row: edges
  // (top/bottom ~25%) mean "reorder as a sibling here"; the middle band means
  // "nest as a child of this row".
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    parentId: string | null;
    projectId: string;
    isNest: boolean;
  } | null>(null);

  // Auto-expand the path to a newly active page, adjusted during render
  // (React's documented pattern for reacting to a changed prop/derived
  // value) rather than in an effect, so it never fires an extra render pass.
  const [prevActiveClientId, setPrevActiveClientId] = useState(activeClientId);
  const [prevActiveProjectId, setPrevActiveProjectId] = useState(activeProjectId);
  if (activeClientId !== prevActiveClientId) {
    setPrevActiveClientId(activeClientId);
    if (activeClientId && !openClients.has(activeClientId)) {
      setOpenClients(new Set(openClients).add(activeClientId));
    }
  }
  if (activeProjectId !== prevActiveProjectId) {
    setPrevActiveProjectId(activeProjectId);
    if (activeProjectId && !openProjects.has(activeProjectId)) {
      setOpenProjects(new Set(openProjects).add(activeProjectId));
    }
  }
  function toggleClient(id: string) {
    setOpenClients((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleProject(id: string) {
    setOpenProjects((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function isClientOpen(id: string) {
    return openClients.has(id);
  }

  function isProjectOpen(id: string) {
    return openProjects.has(id);
  }

  function handleProjectDragOver(clientId: string, targetId: string) {
    if (!draggedProjectId || draggedProjectId === targetId) return;
    setClients((prev) =>
      prev.map((c) => {
        if (c.id !== clientId) return c;
        const fromIdx = c.projects.findIndex((p) => p.id === draggedProjectId);
        const toIdx = c.projects.findIndex((p) => p.id === targetId);
        if (fromIdx === -1 || toIdx === -1) return c;
        const reordered = [...c.projects];
        const [moved] = reordered.splice(fromIdx, 1);
        reordered.splice(toIdx, 0, moved);
        return { ...c, projects: reordered };
      })
    );
  }

  async function handleProjectDragEnd(clientId: string) {
    setDraggedProjectId(null);
    const client = clients.find((c) => c.id === clientId);
    if (!client) return;
    await reorderProjects(client.projects.map((p) => p.id));
  }

  function handlePageDragOver(projectId: string, parentId: string | null, targetId: string) {
    if (!draggedPageId || draggedPageId === targetId) return;
    setClients((prev) =>
      prev.map((c) => ({
        ...c,
        projects: c.projects.map((p) => {
          if (p.id !== projectId) return p;
          return { ...p, pages: reorderPageList(p.pages, parentId, draggedPageId, targetId) };
        }),
      }))
    );
  }

  function reorderPageList(
    pages: NavPage[],
    parentId: string | null,
    fromId: string,
    toId: string
  ): NavPage[] {
    const siblingsHere = parentId === null;
    if (siblingsHere) {
      const fromIdx = pages.findIndex((p) => p.id === fromId);
      const toIdx = pages.findIndex((p) => p.id === toId);
      if (fromIdx !== -1 && toIdx !== -1) {
        const reordered = [...pages];
        const [moved] = reordered.splice(fromIdx, 1);
        reordered.splice(toIdx, 0, moved);
        return reordered;
      }
    }
    return pages.map((p) =>
      p.id === parentId
        ? { ...p, subPages: reorderSiblingList(p.subPages, fromId, toId) }
        : { ...p, subPages: reorderPageList(p.subPages, parentId, fromId, toId) }
    );
  }

  function reorderSiblingList(pages: NavPage[], fromId: string, toId: string): NavPage[] {
    const fromIdx = pages.findIndex((p) => p.id === fromId);
    const toIdx = pages.findIndex((p) => p.id === toId);
    if (fromIdx === -1 || toIdx === -1) return pages;
    const reordered = [...pages];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);
    return reordered;
  }

  async function persistPageOrder(projectId: string, parentId: string | null) {
    const project = clients.flatMap((c) => c.projects).find((p) => p.id === projectId);
    if (!project) return;
    const list = parentId === null ? project.pages : findPageById(project.pages, parentId)?.subPages;
    if (!list) return;
    await reorderPages(list.map((p) => p.id));
  }

  async function finalizePageDrop() {
    const target = dropTarget;
    const draggedId = draggedPageId;
    const originalParentId = draggedPageParentId;
    const originalProjectId = draggedPageProjectId;
    setDraggedPageId(null);
    setDraggedPageParentId(null);
    setDraggedPageProjectId(null);
    setDropTarget(null);
    if (!draggedId || !target || draggedId === target.id) return;
    if (target.projectId !== originalProjectId) return;

    if (target.isNest) {
      await movePageToParent(draggedId, target.id);
      return;
    }

    if (target.parentId === originalParentId) {
      await persistPageOrder(originalProjectId, originalParentId);
    } else {
      await movePageToParent(draggedId, target.parentId);
    }
  }

  function findPageById(pages: NavPage[], id: string): NavPage | undefined {
    for (const p of pages) {
      if (p.id === id) return p;
      const found = findPageById(p.subPages, id);
      if (found) return found;
    }
    return undefined;
  }

  // All indentation is carried by the chain of marginLeft wrappers (one
  // PAGE_INDENT wrapper around the top-level list, one CHILD_INDENT wrapper
  // per nesting level below that) - never by this row's own padding, so it
  // correctly compounds through normal block layout no matter how deep the
  // recursion goes. A row's own paddingLeft is 0 at the top level (the
  // wrapper already lines it up with the project's name) and just enough to
  // clear the tree-line tick for anything nested.
  function renderPage(
    page: NavPage,
    projectId: string,
    parentId: string | null,
    number: string,
    depth: number
  ) {
    const isActive = page.id === activePageId;
    const ownPadding = depth === 0 ? 0 : CHILD_ROW_INDENT;
    const hasSubPages = page.subPages.length > 0;
    const menuItems = [
      { label: "Rename", onClick: () => setRenamingId(page.id) },
      { label: "Archive", onClick: () => archivePage(page.id), danger: true },
    ];
    const canAddSubPage = depth < MAX_PAGE_DEPTH;
    return (
      <div key={page.id}>
        <div
          draggable
          onDragStart={() => {
            setDraggedPageId(page.id);
            setDraggedPageParentId(parentId);
            setDraggedPageProjectId(projectId);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!draggedPageId || draggedPageId === page.id) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = (e.clientY - rect.top) / rect.height;
            const isNest = depth < MAX_PAGE_DEPTH && ratio > 0.25 && ratio < 0.75;
            setDropTarget({ id: page.id, parentId, projectId, isNest });
            if (!isNest && draggedPageParentId === parentId && draggedPageProjectId === projectId) {
              handlePageDragOver(projectId, parentId, page.id);
            }
          }}
          onDragEnd={finalizePageDrop}
          className={`group flex items-center py-1.5 pr-3 text-xs ${
            dropTarget?.id === page.id
              ? dropTarget.isNest
                ? "bg-dupe-bg"
                : "outline outline-1 outline-dupe"
              : isActive
                ? "bg-dupe-bg"
                : ""
          }`}
          style={{ paddingLeft: `${ownPadding}px` }}
        >
          <span className="mr-1 flex-shrink-0"><DocumentIcon /></span>
          <span className="mr-1 flex-shrink-0 whitespace-nowrap text-xs font-medium tabular-nums text-muted-text">
            {number}
          </span>
          {renamingId === page.id ? (
            <InlineRename
              value={page.title}
              onSave={(next) => {
                setRenamingId(null);
                renamePage(page.id, next);
              }}
              onCancel={() => setRenamingId(null)}
              className="text-xs font-medium"
            />
          ) : (
            <Link
              href={`/pages/${page.id}`}
              draggable={false}
              className={`min-w-0 flex-1 truncate font-medium ${
                isActive ? "text-ink" : "text-muted-text hover:text-ink"
              }`}
            >
              {page.title}
            </Link>
          )}
          {canAddSubPage ? (
            <Link
              href={`/pages/${page.id}/add-sub-page?number=${encodeURIComponent(number)}&title=${encodeURIComponent(page.title)}`}
              title="Add sub-page"
              aria-label="Add sub-page"
              draggable={false}
              className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded text-muted-text opacity-0 hover:bg-line-soft hover:text-ink group-hover:opacity-100"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-3.5 w-3.5">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </Link>
          ) : null}
          <RowMenu items={menuItems} />
        </div>
        {hasSubPages ? (
          // marginLeft is measured from this row's own container edge, which
          // sits ownPadding to the LEFT of where this row's own number
          // actually starts - add ownPadding back so the trunk lands
          // CHILD_INDENT past this row's number, not past its container.
          <div className="border-l border-line-soft" style={{ marginLeft: `${ownPadding + CHILD_INDENT}px` }}>
            {page.subPages.map((sub, i) => {
              // Top-level pages are numbered "N.0" — their direct children
              // replace the ".0" with ".1", ".2"... anything deeper appends a
              // new segment to the full parent number instead, so 1.1's
              // child is 1.1.1, not 1.1.
              const childNumber =
                depth === 0 ? `${number.split(".")[0]}.${i + 1}` : `${number}.${i + 1}`;
              return (
                <div key={sub.id} className="relative">
                  <span
                    aria-hidden
                    className="pointer-events-none absolute bg-line-soft"
                    style={{ left: 0, top: "13px", width: `${TICK_WIDTH}px`, height: "1px" }}
                  />
                  {renderPage(sub, projectId, page.id, childNumber, depth + 1)}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <nav className="flex flex-col text-sm">
      {scoped ? (
        <button
          type="button"
          onClick={() => exitClientWorkspace()}
          className="flex items-center gap-1.5 border-b border-line-soft px-3 py-2.5 text-left text-xs font-semibold text-muted-text hover:text-ink"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 flex-shrink-0">
            <path d="M15 18l-6-6 6-6" />
          </svg>
          All clients
        </button>
      ) : null}
      {clients.map((client) => {
        const clientOpen = isClientOpen(client.id);
        return (
          <div key={client.id} className="border-b border-line-soft">
            <div className="group flex w-full items-center gap-2.5 px-3 py-3 hover:bg-paper">
              <button
                type="button"
                aria-hidden="true"
                tabIndex={-1}
                onClick={() => toggleClient(client.id)}
                className="relative flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-line-soft text-[10px] font-bold text-ink"
              >
                <span className="flex items-center justify-center group-hover:hidden">
                  {client.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={client.logoUrl}
                      alt={client.name}
                      className="h-6 w-6 rounded-full object-cover"
                    />
                  ) : (
                    client.name.slice(0, 1).toUpperCase()
                  )}
                </span>
                <span className="hidden items-center justify-center group-hover:flex">
                  <Chevron open={clientOpen} />
                </span>
              </button>
              <button
                type="button"
                onClick={() => toggleClient(client.id)}
                className="flex flex-1 items-center text-left"
              >
                <span className="flex-1 truncate font-bold text-ink">{client.name}</span>
              </button>
              <Link
                href={`/projects/new?clientId=${client.id}`}
                title="New project"
                aria-label="New project"
                className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded text-muted-text opacity-0 hover:bg-line-soft hover:text-ink group-hover:opacity-100"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-3.5 w-3.5">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </Link>
              <RowMenu
                items={[
                  { label: "Edit client", onClick: () => router.push(`/clients/${client.id}/edit`) },
                  { label: "Archive", onClick: () => archiveClient(client.id), danger: true },
                ]}
              />
            </div>

            {clientOpen ? (
              <div className="pb-1">
                {client.projects.map((project) => {
                  const projectOpen = isProjectOpen(project.id);
                  return (
                    <div key={project.id}>
                      <div
                        draggable
                        onDragStart={() => setDraggedProjectId(project.id)}
                        onDragOver={(e) => {
                          e.preventDefault();
                          handleProjectDragOver(client.id, project.id);
                        }}
                        onDragEnd={() => handleProjectDragEnd(client.id)}
                        className={`group flex w-full items-center gap-2 py-2 pr-3 hover:bg-paper ${
                          project.id === activeProjectId ? "bg-dupe-bg" : ""
                        }`}
                        style={{ paddingLeft: `${PROJECT_INDENT}px` }}
                      >
                        <button
                          type="button"
                          aria-hidden="true"
                          tabIndex={-1}
                          onClick={() => toggleProject(project.id)}
                          className="relative flex h-3.5 w-3.5 flex-shrink-0 items-center justify-center"
                        >
                          <span className="flex items-center justify-center group-hover:hidden">
                            <FolderIcon open={projectOpen} />
                          </span>
                          <span className="hidden items-center justify-center group-hover:flex">
                            <Chevron open={projectOpen} />
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleProject(project.id)}
                          className="flex min-w-0 flex-1 items-center text-left"
                        >
                          <span className="min-w-0 flex-1 truncate text-xs font-bold text-ink">{project.title}</span>
                        </button>
                        <Link
                          href={`/projects/${project.id}/setup`}
                          title="New page"
                          aria-label="New page"
                          className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded text-muted-text opacity-0 hover:bg-line-soft hover:text-ink group-hover:opacity-100"
                        >
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-3.5 w-3.5">
                            <line x1="12" y1="5" x2="12" y2="19" />
                            <line x1="5" y1="12" x2="19" y2="12" />
                          </svg>
                        </Link>
                        <RowMenu
                          items={[
                            { label: "Archive", onClick: () => archiveProject(project.id), danger: true },
                          ]}
                        />
                      </div>

                      {projectOpen ? (
                        <div className="pb-1">
                          {project.pages.length > 0 ? (
                            <div style={{ marginLeft: `${PAGE_INDENT}px` }}>
                              {project.pages.map((page, i) =>
                                renderPage(page, project.id, null, `${i + 1}.0`, 0)
                              )}
                            </div>
                          ) : null}
                          {project.pages.length === 0 ? (
                            <p
                              className="truncate py-1.5 pr-3 text-xs text-muted-text"
                              style={{ paddingLeft: `${PAGE_INDENT}px` }}
                            >
                              No pages yet
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        );
      })}

      <Link
        href={scoped && clients[0] ? `/projects/new?clientId=${clients[0].id}` : "/projects/new"}
        className="px-3 py-3 text-left text-xs font-semibold text-dupe hover:underline"
      >
        + New project
      </Link>
      <Link
        href="/vault"
        className="px-3 pb-3 text-left text-xs font-semibold text-muted-text hover:text-ink hover:underline"
      >
        Archive / Vault
      </Link>
    </nav>
  );
}
