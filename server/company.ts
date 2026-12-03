import { randomUUID } from 'node:crypto';
import type { SubscriptionSelection } from '../lib/subscription-selection';
import { branchKinds } from '../lib/branch-kinds';
import { query } from './database';

export { branchKinds };

export class CompanyError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const orderId = (tenantId: string) => {
  if (!/^sub-[a-f0-9-]{36}$/.test(tenantId)) throw new CompanyError(403, 'Firma paneli için firma admini hesabı gerekir.');
  return tenantId.slice(4);
};

/** The stores (branches) a company bought; every company-level action is limited to these. */
export async function tenantStoreIds(tenantId: string) {
  const { rows } = await query<{ id: string }>(`SELECT store_id AS id FROM subscription_stores WHERE order_id = $1
    ORDER BY (regexp_replace(store_id, '^.*-', ''))::int`, [orderId(tenantId)]);
  return rows.map(row => row.id);
}

type Person = { email: string; displayName: string | null; role: 'manager' | 'staff'; active: boolean; storeId: string };

export async function companyOverview(tenantId: string) {
  const id = orderId(tenantId);
  const [{ rows: [order] }, { rows: branches }] = await Promise.all([
    query<{ company: string; selection: SubscriptionSelection; seats: number; kind: string; expiresAt: Date | null }>(`
      SELECT company, selection, seats, kind, expires_at AS "expiresAt" FROM subscription_orders WHERE id = $1`, [id]),
    query<{ id: string; document: { name?: string; code?: string; kind?: string; city?: string } }>(`
      SELECT s.id, s.document FROM stores s JOIN subscription_stores ss ON ss.store_id = s.id WHERE ss.order_id = $1
      ORDER BY (regexp_replace(s.id, '^.*-', ''))::int`, [id]),
  ]);
  if (!order) throw new CompanyError(404, 'Firma aboneliği bulunamadı.');
  const { rows: people } = await query<Person>(`
    SELECT id AS email, document->>'displayName' AS "displayName",
      CASE WHEN document->'roles' ? 'manager' THEN 'manager' ELSE 'staff' END AS role,
      document->>'active' = 'true' AS active, store_id AS "storeId"
    FROM accounts WHERE store_id = ANY($1) AND (document->'roles' ? 'manager' OR document->'roles' ? 'staff')
    ORDER BY document->>'displayName', id`, [branches.map(branch => branch.id)]);
  return {
    company: order.company, plan: order.selection.plan, period: order.selection.period, stores: order.selection.stores,
    modules: order.selection.modules, seats: order.seats, trial: order.kind === 'trial',
    expiresAt: order.expiresAt?.toISOString() ?? null,
    branches: branches.map(branch => ({
      id: branch.id, name: branch.document.name ?? branch.id, code: branch.document.code ?? '',
      kind: branch.document.kind ?? 'Şube', city: branch.document.city ?? '',
      managers: people.filter(person => person.storeId === branch.id && person.role === 'manager'),
      staff: people.filter(person => person.storeId === branch.id && person.role === 'staff').length,
      activeUsers: people.filter(person => person.storeId === branch.id && person.active).length,
    })),
  };
}

export async function updateBranch(tenantId: string, body: Record<string, unknown>) {
  const stores = await tenantStoreIds(tenantId);
  const text = (value: unknown, max: number, required = false) => {
    const result = typeof value === 'string' ? value.trim() : '';
    if ((required && !result) || result.length > max || result.includes('\u0000')) return null;
    return result;
  };
  const name = text(body.name, 100, true);
  const code = text(body.code, 20);
  const city = text(body.city, 50);
  if (typeof body.storeId !== 'string' || !stores.includes(body.storeId)) throw new CompanyError(404, 'Şube bulunamadı.');
  if (name === null || code === null || city === null || (code && !/^[A-Za-z0-9-]+$/.test(code)) ||
    !(branchKinds as readonly unknown[]).includes(body.kind)) {
    throw new CompanyError(400, 'Şube adı, kodu (harf, rakam, tire), türü ve ilini kontrol edin.');
  }
  if (code) {
    const { rows: [duplicate] } = await query(`SELECT 1 FROM stores WHERE id = ANY($1) AND id <> $2 AND document->>'code' = $3`,
      [stores, body.storeId, code]);
    if (duplicate) throw new CompanyError(409, 'Bu şube kodu başka bir şubede kullanılıyor.');
  }
  await query(`UPDATE stores SET document = document || $2::jsonb WHERE id = $1`,
    [body.storeId, JSON.stringify({ name, code, kind: body.kind, city })]);
}

/* Staff → own branch manager messages. Staff only ever write to the managers of their own store. */

type Session = { role: string; email: string; displayName?: string; storeId: string };

export async function sendStaffMessage(session: Session, body: Record<string, unknown>) {
  if (session.role !== 'staff') throw new CompanyError(403, 'Bilgi mesajını personel gönderir.');
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > 1000 || message.includes('\u0000')) throw new CompanyError(400, 'Mesaj 1–1000 karakter olmalıdır.');
  await query(`INSERT INTO staff_messages (id, store_id, sender, sender_name, body) VALUES ($1,$2,$3,$4,$5)`,
    [randomUUID(), session.storeId, session.email, session.displayName ?? session.email, message]);
}

export async function listStaffMessages(session: Session) {
  if (session.role !== 'staff' && session.role !== 'manager') throw new CompanyError(403, 'Bu alan personel ve yöneticiye aittir.');
  const own = session.role === 'staff';
  const { rows } = await query<{ id: string; senderName: string; body: string; createdAt: Date; readAt: Date | null }>(`
    SELECT id, sender_name AS "senderName", body, created_at AS "createdAt", read_at AS "readAt" FROM staff_messages
    WHERE store_id = $1 ${own ? 'AND sender = $2' : ''} ORDER BY read_at IS NOT NULL, created_at DESC LIMIT 100`,
  own ? [session.storeId, session.email] : [session.storeId]);
  return rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString(), readAt: row.readAt?.toISOString() ?? null }));
}

export async function markStaffMessageRead(session: Session, id: unknown) {
  if (session.role !== 'manager') throw new CompanyError(403, 'Mesajları şube yöneticisi okur.');
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) throw new CompanyError(400, 'Geçersiz mesaj.');
  await query('UPDATE staff_messages SET read_at = now() WHERE id = $1 AND store_id = $2 AND read_at IS NULL', [id, session.storeId]);
}
