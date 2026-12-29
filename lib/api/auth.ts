import type { User } from '@supabase/supabase-js';
import type { Customer, Salon } from '@/types/database';
import { normalizeSalon } from './catalog';
import { getSupabase, must } from './client';

function normalizeBdPhone(value: string): string {
  const d = value.replace(/\D/g, '');
  const full = d.startsWith('8801') ? d : d.startsWith('01') ? `88${d}` : d;
  if (!/^8801[3-9]\d{8}$/.test(full)) {
    throw new Error(
      'Enter a valid Bangladesh mobile number (e.g. 01711223344).',
    );
  }
  return `+${full}`;
}

function draftSalonFromUser(user: User): Salon {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name = typeof meta.full_name === 'string' && meta.full_name.trim();
  return {
    salon_id: '',
    manager_name: name || (user.email?.split('@')[0] ?? 'Salon Manager'),
    manager_contact:
      typeof meta.phone_number === 'string' ? meta.phone_number : '',
    manager_email: user.email ?? '',
    salon_name: '',
    salon_address: '',
    area: '',
    salon_description: '',
    opening_time: '09:00',
    closing_time: '22:00',
    avg_slot_time_min: 20,
    closed_weekdays: [],
    registration_date: new Date().toISOString().slice(0, 10),
    account_status: 'Draft',
    rating: 0,
    review_count: 0,
  };
}

const toManagerResult = (row: Salon | null, user: User) => {
  if (!row?.salon_id)
    return { salon: draftSalonFromUser(user), needsSetup: true };
  const salon = normalizeSalon(row);
  return {
    salon,
    needsSetup: salon.account_status === 'Draft' || !salon.salon_name,
  };
};

const assertActiveCustomer = (profile: Customer) => {
  if (profile.account_status !== 'Active') {
    throw new Error('This customer account is not active. Contact support.');
  }
  return profile;
};

async function sessionUser(required = true): Promise<User | null> {
  const { data, error } = await getSupabase().auth.getSession();
  if (error) throw error;
  if (!data.session?.user && required) {
    throw new Error('Your sign-in session is invalid or has expired.');
  }
  return data.session?.user ?? null;
}

const findByUser = <T>(table: string, col: string, userId: string) =>
  must(
    getSupabase().from(table).select('*').eq(col, userId).maybeSingle(),
  ) as Promise<T | null>;

export async function signInPassword(email: string, password: string) {
  const { error } = await getSupabase().auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw error;
}

export async function signUpPassword(
  role: 'customer' | 'manager',
  input: {
    email: string;
    password: string;
    full_name: string;
    phone_number: string;
    age?: number;
  },
) {
  const { data, error } = await getSupabase().auth.signUp({
    email: input.email.trim().toLowerCase(),
    password: input.password,
    options: {
      data: {
        role,
        full_name: input.full_name.trim(),
        phone_number: normalizeBdPhone(input.phone_number),
        ...(input.age !== undefined ? { age: input.age } : {}),
      },
    },
  });
  if (error) throw error;
  return { needsConfirmation: !data.session };
}

export async function sendEmailOtp(
  role: 'customer' | 'manager',
  email: string,
  profile?: { full_name: string; age: number; phone_number: string },
) {
  const data =
    role === 'manager'
      ? { role: 'manager' }
      : profile
        ? {
            role: 'customer',
            ...profile,
            phone_number: normalizeBdPhone(profile.phone_number),
          }
        : undefined;
  const { error } = await getSupabase().auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: {
      shouldCreateUser: role === 'manager' || Boolean(profile),
      ...(data ? { data } : {}),
    },
  });
  if (error) throw error;
}

export const signOut = () => getSupabase().auth.signOut();

export async function getSignedInCustomer(): Promise<Customer> {
  const user = (await sessionUser())!;
  const profile = await findByUser<Customer>(
    'customer',
    'auth_user_id',
    user.id,
  );
  if (!profile?.customer_id) {
    throw new Error(
      'No customer profile linked to this email. Create an account first.',
    );
  }
  return assertActiveCustomer(profile);
}

export async function getSignedInManager() {
  const user = (await sessionUser())!;
  const row = await findByUser<Salon>('salon', 'manager_auth_user_id', user.id);
  return toManagerResult(row, user);
}

export async function restoreIdentity(): Promise<
  | { role: 'customer'; profile: Customer }
  | { role: 'manager'; profile: Salon; needsSetup: boolean }
  | null
> {
  const user = await sessionUser(false);
  if (!user) return null;
  const [customer, salonRow] = await Promise.all([
    findByUser<Customer>('customer', 'auth_user_id', user.id),
    findByUser<Salon>('salon', 'manager_auth_user_id', user.id),
  ]);
  if (customer?.customer_id) {
    return { role: 'customer', profile: assertActiveCustomer(customer) };
  }
  if (salonRow?.salon_id || user.user_metadata?.role === 'manager') {
    const { salon, needsSetup } = toManagerResult(salonRow, user);
    return { role: 'manager', profile: salon, needsSetup };
  }
  return null;
}
