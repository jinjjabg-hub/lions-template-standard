import 'server-only';
import { sendNotification } from 'web-push';
import { call, vault } from './supabase';

export const pushKey = () => (process.env.VAPID_PRIVATE_KEY ? process.env.VAPID_PUBLIC_KEY ?? '' : '');

/** 앱 알림을 보내고 몇 명에게 갔는지 말로 돌려준다. 누구에게 보낼지는 DB(queue_push)가 정한다. */
export async function push(kind: 'event_new' | 'event_remind' | 'event_cancel' | 'notice', id: string): Promise<string> {
  if (!pushKey()) return '앱 알림이 아직 준비되지 않아 보내지 않았습니다.';
  const q = await call<{ batch: string; missing: number }>('queue_push', { p_kind: kind, p_id: id });
  const { data, error } = await vault().rpc('push_take', { p_batch: q.batch });
  if (error) return '앱 알림을 보내지 못했습니다.';
  const list = data as { endpoint: string; p256dh: string; auth: string; person_id: string; title: string; body: string; url: string }[];
  const vapidDetails = { subject: process.env.VAPID_SUBJECT || `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? 'example.com'}`, publicKey: pushKey(), privateKey: process.env.VAPID_PRIVATE_KEY! };
  const reached = new Set<string>(), gone: string[] = [];
  for (let i = 0; i < list.length; i += 20) await Promise.all(list.slice(i, i + 20).map(async (s) => {
    try {
      await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: s.title, body: s.body, url: s.url }), { vapidDetails, TTL: 86400, timeout: 8000 });
      reached.add(s.person_id);
    } catch (e) { if ([404, 410].includes((e as { statusCode?: number }).statusCode ?? 0)) gone.push(s.endpoint); }
  }));
  if (gone.length) await vault().rpc('push_gone', { p_endpoints: gone });
  const failed = new Set(list.map((s) => s.person_id)).size - reached.size;
  return `앱 알림을 ${reached.size}명에게 보냈습니다.${q.missing ? ` ${q.missing}명은 알림을 켜지 않았습니다.` : ''}${failed ? ` ${failed}명에게는 보내지 못했습니다.` : ''}`;
}
