import { ViewerClient } from "./viewer-client";

export default async function ViewSessionPage({
  params,
}: {
  params: Promise<{ shareToken: string }>;
}) {
  const { shareToken } = await params;
  return <ViewerClient shareToken={shareToken} />;
}
