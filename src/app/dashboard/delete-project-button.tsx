"use client";

import { useTransition } from "react";
import { deleteProject } from "./actions";

export function DeleteProjectButton({
  projectId,
  projectTitle,
}: {
  projectId: string;
  projectTitle: string;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (
          !window.confirm(
            `Delete "${projectTitle}" and all its sessions? This cannot be undone.`
          )
        )
          return;
        startTransition(() => {
          deleteProject(projectId);
        });
      }}
      className="text-xs text-cut hover:underline disabled:opacity-50"
    >
      Delete
    </button>
  );
}
