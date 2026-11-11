import 'server-only';
import { headers } from 'next/headers';

/** Best-effort client IP for audit rows from server components (no Request object). */
export async function reqIpFromHeaders(): Promise<string | null> {
  try {
    const h = await headers();
    return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || null;
  } catch {
    return null;
  }
}
