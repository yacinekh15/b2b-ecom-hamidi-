// Edge Function "notify" — PLACEHOLDER (not in scope yet).
//
// TODO: send email / WhatsApp messages for new notifications.
// How it would be wired:
//   1. Supabase Dashboard → Database → Webhooks → "Create a new hook" on
//      table public.notifications, event INSERT, type "Supabase Edge
//      Functions", function "notify".
//   2. Here: read the inserted row (payload.record: user_id, kind, order_id,
//      data), load the user's phone / preferred_lang with the service role
//      client, build the message in French or Arabic from kind + data (same
//      texts as the app, see messages/*.json "notifications"), and call the
//      email / WhatsApp provider. Keep provider keys in Edge Function secrets.
//
// For now it only acknowledges the call, so a webhook can already point here.

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const payload = await req.json().catch(() => null);
  console.log("notify (placeholder)", payload?.type, payload?.record?.kind, payload?.record?.id);
  return new Response(JSON.stringify({ ok: true, sent: false, reason: "not implemented" }), {
    headers: { "Content-Type": "application/json" },
  });
});
