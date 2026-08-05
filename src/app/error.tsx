"use client";

import { useEffect } from "react";
import { logger } from "@/lib/logger";

export default function ErrorPage({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    logger.error("Unhandled error in route segment", {
      message: error.message,
      digest: error.digest,
      stack: error.stack,
    });
  }, [error]);

  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 p-8 text-center">
      <h2 className="text-lg font-semibold">Something went wrong</h2>
      <p className="text-sm text-neutral-500">
        The team has been notified. You can try again, or go back to the dashboard.
      </p>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => unstable_retry()}
          className="rounded-md border px-3 py-1.5 text-sm"
        >
          Try again
        </button>
        <a href="/dashboard" className="rounded-md border px-3 py-1.5 text-sm">
          Back to dashboard
        </a>
      </div>
    </div>
  );
}
