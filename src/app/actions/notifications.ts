"use server";

import { z } from "zod";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/** Marks some (or all, without ids) of my notifications as read. */
export async function markNotificationsRead(ids?: number[]): Promise<{ ok: boolean }> {
  const viewer = await getViewer();
  if (!viewer || !viewer.isActive) return { ok: false };
  const parsed = z.array(z.number().int().positive()).max(200).optional().safeParse(ids);
  if (!parsed.success) return { ok: false };
  const db = await createClient();
  let q = db
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", viewer.id)
    .is("read_at", null);
  if (parsed.data) q = q.in("id", parsed.data);
  const { error } = await q;
  return { ok: !error };
}
