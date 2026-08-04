"use client";

import { useState } from "react";
import Link from "next/link";
import { renameProject, archiveProject, reorderProjects } from "@/app/(workspace)/tree-actions";

type Project = { id: string; title: string };

export function ProjectsEditor({ initialProjects }: { initialProjects: Project[] }) {
  const [projects, setProjects] = useState(initialProjects);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  function handleDragOver(targetId: string) {
    if (!draggedId || draggedId === targetId) return;
    setProjects((prev) => {
      const fromIdx = prev.findIndex((p) => p.id === draggedId);
      const toIdx = prev.findIndex((p) => p.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const reordered = [...prev];
      const [moved] = reordered.splice(fromIdx, 1);
      reordered.splice(toIdx, 0, moved);
      return reordered;
    });
  }

  async function handleDragEnd() {
    setDraggedId(null);
    await reorderProjects(projects.map((p) => p.id));
  }

  async function handleArchive(project: Project) {
    if (!window.confirm(`Archive "${project.title}"? You can restore it from the Vault.`)) return;
    await archiveProject(project.id);
    setProjects((prev) => prev.filter((p) => p.id !== project.id));
  }

  return (
    <ul className="flex flex-col gap-1">
      {projects.map((project) => (
        <li
          key={project.id}
          draggable
          onDragStart={() => setDraggedId(project.id)}
          onDragOver={(e) => {
            e.preventDefault();
            handleDragOver(project.id);
          }}
          onDragEnd={handleDragEnd}
          className={`flex items-center gap-2 rounded-md border border-line bg-white px-3 py-2 ${
            draggedId === project.id ? "opacity-50" : ""
          }`}
        >
          <span className="cursor-grab text-muted-text" title="Drag to reorder">
            ⠿
          </span>
          {renamingId === project.id ? (
            <input
              autoFocus
              defaultValue={project.title}
              onBlur={(e) => {
                setRenamingId(null);
                const next = e.target.value.trim();
                if (next && next !== project.title) {
                  renameProject(project.id, next);
                  setProjects((prev) =>
                    prev.map((p) => (p.id === project.id ? { ...p, title: next } : p))
                  );
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") setRenamingId(null);
              }}
              className="min-w-0 flex-1 rounded border border-dupe px-1.5 py-0.5 text-sm text-ink outline-none"
            />
          ) : (
            <Link
              href={`/projects/${project.id}/setup`}
              className="min-w-0 flex-1 truncate text-sm text-ink hover:text-dupe"
            >
              {project.title}
            </Link>
          )}
          <button
            type="button"
            onClick={() => setRenamingId(project.id)}
            className="rounded-md border border-line px-2.5 py-1 text-xs font-semibold text-ink hover:border-dupe hover:text-dupe"
          >
            Rename
          </button>
          <button
            type="button"
            onClick={() => handleArchive(project)}
            className="rounded-md border border-line px-2.5 py-1 text-xs font-semibold text-muted-text hover:border-cut hover:text-cut"
          >
            Archive
          </button>
        </li>
      ))}
      {projects.length === 0 ? <li className="text-xs text-muted-text">No projects.</li> : null}
    </ul>
  );
}
