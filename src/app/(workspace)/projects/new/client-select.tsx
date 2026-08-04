"use client";

import { useRouter } from "next/navigation";

const NEW_CLIENT_VALUE = "__new__";

export function ClientSelect({
  clients,
  defaultClientId,
}: {
  clients: { id: string; name: string }[];
  defaultClientId?: string;
}) {
  const router = useRouter();

  return (
    <select
      name="client_id"
      required
      defaultValue={defaultClientId ?? ""}
      onChange={(e) => {
        if (e.target.value === NEW_CLIENT_VALUE) {
          router.push(`/clients/new?returnTo=${encodeURIComponent("/projects/new")}`);
        }
      }}
      className="rounded-md border border-line px-2.5 py-2 text-sm text-ink outline-none focus:border-ink"
    >
      <option value="" disabled>
        Select a client
      </option>
      {clients.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
      <option value={NEW_CLIENT_VALUE}>+ Add new client</option>
    </select>
  );
}
