import type { AppNotification } from '@/types/database';
import { getSupabase, must } from './client';

export type NotifRole = 'customer' | 'manager';

export const fetchNotifications = (role: NotifRole, recipientId: string) =>
  must(
    getSupabase()
      .from('notification')
      .select('*')
      .eq('recipient_role', role)
      .eq('recipient_id', recipientId)
      .order('created_at', { ascending: false })
      .limit(40),
  ) as Promise<AppNotification[]>;

export const markNotificationRead = (id: string) =>
  must(getSupabase().from('notification').update({ read: true }).eq('id', id));

export const markAllNotificationsRead = (
  role: NotifRole,
  recipientId: string,
) =>
  must(
    getSupabase()
      .from('notification')
      .update({ read: true })
      .eq('recipient_role', role)
      .eq('recipient_id', recipientId)
      .eq('read', false),
  );

export const deleteAllNotifications = (role: NotifRole, recipientId: string) =>
  must(
    getSupabase()
      .from('notification')
      .delete()
      .eq('recipient_role', role)
      .eq('recipient_id', recipientId),
  );
