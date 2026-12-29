import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!url || !key) {
    throw new Error('Supabase is not configured. Check your .env.local file.');
  }
  return (client ??= createClient(url, key, {
    auth: {
      storage: AsyncStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  }));
}

export async function must<T>(
  promise: PromiseLike<{ data: T; error: { message: string } | null }>,
): Promise<T> {
  const { data, error } = await promise;
  if (error) throw new Error(error.message);
  return data;
}

export const rpc = <T>(
  fn: string,
  args?: Record<string, unknown>,
): Promise<T> => must(getSupabase().rpc(fn, args));

export const unwrapOne = <T>(res: T | T[], errMsg: string): T => {
  const row = Array.isArray(res) ? res[0] : res;
  if (!row) throw new Error(errMsg);
  return row;
};

export const trimTime = (t?: string | null, fallback = '09:00') =>
  t ? t.slice(0, 5) : fallback;

export const uid = (prefix: string) =>
  `${prefix}-${Math.random().toString(36).slice(2, 12).toUpperCase()}`;

export const errorMessage = (err: unknown): string =>
  err instanceof Error
    ? err.message
    : (err as { message?: string })?.message ||
      'Request failed. Please try again.';
