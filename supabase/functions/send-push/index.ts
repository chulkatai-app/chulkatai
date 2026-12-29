import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const secretKeys = Deno.env.get('SUPABASE_SECRET_KEYS');
const adminKey =
  (secretKeys
    ? (JSON.parse(secretKeys) as Record<string, string>).default
    : null) ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const sb = createClient(Deno.env.get('SUPABASE_URL')!, adminKey);
const expoToken = Deno.env.get('EXPO_ACCESS_TOKEN');
const webhookSecret = Deno.env.get('PUSH_WEBHOOK_SECRET');

const json = (body: unknown, status = 200) => Response.json(body, { status });

const secretsMatch = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

type RecordPayload = {
  type?: string;
  record?: {
    recipient_role?: 'customer' | 'manager';
    recipient_id?: string;
    title?: string;
    message?: string;
    appointment_id?: string | null;
  };
};

export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'POST')
      return json({ error: 'Method not allowed' }, 405);
    if (!webhookSecret)
      return json({ error: 'PUSH_WEBHOOK_SECRET missing' }, 500);
    if (
      !secretsMatch(req.headers.get('x-webhook-secret') ?? '', webhookSecret)
    ) {
      return json({ error: 'Unauthorized' }, 401);
    }

    const { type, record } = ((await req.json().catch(() => null)) ??
      {}) as RecordPayload;
    if (type && type !== 'INSERT') return json({ skipped: type });
    if (!record?.recipient_role || !record.recipient_id) {
      return json({ skipped: 'missing recipient' });
    }

    const { data: rows, error } = await sb
      .from('push_token')
      .select('token')
      .eq('recipient_role', record.recipient_role)
      .eq('recipient_id', record.recipient_id);
    if (error) return json({ error: error.message }, 500);
    if (!rows?.length) return json({ sent: 0 });

    const title = record.title ?? 'CHULKATAI';
    const body = record.message ?? 'You have a new update.';
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(expoToken ? { Authorization: `Bearer ${expoToken}` } : {}),
    };

    const stale: string[] = [];
    for (let i = 0; i < rows.length; i += 100) {
      const chunk = rows.slice(i, i + 100);
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(
          chunk.map(({ token }: { token: string }) => ({
            to: token,
            sound: 'default',
            channelId: 'default',
            title,
            body,
            data: {
              appointment_id: record.appointment_id ?? null,
              title,
              message: body,
            },
          })),
        ),
      });
      if (!res.ok) return json({ error: `Expo Push ${res.status}` }, 502);
      const { data = [] } = (await res.json()) as {
        data?: Array<{ status?: string; details?: { error?: string } }>;
      };
      data.forEach((t, idx) => {
        if (
          t.status === 'error' &&
          t.details?.error === 'DeviceNotRegistered'
        ) {
          stale.push(chunk[idx].token);
        }
      });
    }

    if (stale.length) await sb.from('push_token').delete().in('token', stale);
    return json({ sent: rows.length, pruned: stale.length });
  },
};
