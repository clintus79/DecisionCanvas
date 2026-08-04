"use client";

import { useRouter } from "next/navigation";

export function CloseButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => router.back()}
      className="text-xs font-semibold text-[#6b6a82] hover:text-ink"
    >
      Close ✕
    </button>
  );
}
