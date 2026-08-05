// Reads outgoing auth emails from the local Supabase stack's email-testing
// server (Mailpit) — never a real inbox, never production mail.

interface MailpitMessageSummary {
  ID: string;
  To: { Address: string }[];
}

interface MailpitMessageListResponse {
  messages: MailpitMessageSummary[];
}

interface MailpitMessageDetail {
  Text?: string;
  HTML?: string;
}

export async function waitForAuthLink(
  mailpitUrl: string,
  toEmail: string,
  { timeoutMs = 20_000, pollIntervalMs = 500 }: { timeoutMs?: number; pollIntervalMs?: number } = {}
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let lastSeenBody = "";

  while (Date.now() < deadline) {
    const listRes = await fetch(`${mailpitUrl}/api/v1/messages?limit=50`);
    const list = (await listRes.json()) as MailpitMessageListResponse;
    const match = list.messages?.find((m) => m.To?.some((t) => t.Address === toEmail));

    if (match) {
      const detailRes = await fetch(`${mailpitUrl}/api/v1/message/${match.ID}`);
      const detail = (await detailRes.json()) as MailpitMessageDetail;
      const body = detail.Text || detail.HTML || "";
      lastSeenBody = body;

      const urls = body.match(/https?:\/\/[^\s"'<>)]+/g) ?? [];
      const authUrl =
        urls.find((u) => u.includes("/auth/v1/verify")) ??
        urls.find((u) => u.includes("/auth/callback")) ??
        urls.find((u) => u.includes("token=")) ??
        urls[0];

      if (authUrl) return authUrl;
    }

    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }

  throw new Error(
    `Timed out waiting for an auth email to ${toEmail}. Last message body seen:\n${lastSeenBody}`
  );
}
