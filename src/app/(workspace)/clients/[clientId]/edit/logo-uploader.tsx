"use client";

import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { updateClientLogoUrl } from "@/app/(workspace)/tree-actions";

export function LogoUploader({
  clientId,
  ownerId,
  clientName,
  initialLogoUrl,
}: {
  clientId: string;
  ownerId: string;
  clientName: string;
  initialLogoUrl: string | null;
}) {
  const [logoUrl, setLogoUrl] = useState(initialLogoUrl);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const supabase = createClient();

  async function handleFile(file: File) {
    setUploading(true);
    setError(null);
    const ext = file.name.split(".").pop() ?? "png";
    const path = `${ownerId}/${clientId}-${Date.now()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("client-logos")
      .upload(path, file, { upsert: true });
    if (uploadError) {
      setError(uploadError.message);
      setUploading(false);
      return;
    }

    const { data } = supabase.storage.from("client-logos").getPublicUrl(path);
    await updateClientLogoUrl(clientId, data.publicUrl);
    setLogoUrl(data.publicUrl);
    setUploading(false);
  }

  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        title="Upload logo"
        className="flex h-16 w-16 flex-shrink-0 items-center justify-center overflow-hidden rounded-full border-[1.5px] border-line bg-line-soft text-xl font-bold text-ink hover:border-dupe"
      >
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt={clientName} className="h-full w-full object-cover" />
        ) : (
          clientName.slice(0, 1).toUpperCase()
        )}
      </button>
      <div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="rounded-md border-[1.5px] border-dupe px-3 py-1.5 text-xs font-semibold text-dupe hover:bg-dupe-bg disabled:opacity-50"
        >
          {uploading ? "Uploading…" : logoUrl ? "Replace logo" : "Upload logo"}
        </button>
        {error ? <p className="mt-1 text-xs text-cut">{error}</p> : null}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}
