import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { calculateSubscriptionQuote, type PlanId, type SubscriptionSelection } from '../lib/subscription-selection';
export { parseSubscriptionSelection, subscriptionSelectionHref } from '../lib/subscription-selection';
export { mayManagePaidSubscriptions } from './subscription-access';
import { storeModules } from '../lib/store-operations';
import { ensureSchema, query, transaction } from './database';

export class SubscriptionError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

type Credentials = { salt: string; passwordHash: string };
type Order = {
  id: string; email: string; company: string; managerName: string; selection: SubscriptionSelection;
  seats: number; amountKurus: number; createdAt: Date; approvedAt: Date | null; expiresAt: Date | null;
};
const columns = `id, email, company, manager_name AS "managerName", selection, seats, amount_kurus AS "amountKurus",
  created_at AS "createdAt", approved_at AS "approvedAt", expires_at AS "expiresAt"`;
export const isSubscriptionOrderId = (value: unknown) =>
  typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);

export async function submitSubscriptionOrder(input: {
  email: string; company: string; managerName: string; credentials: Credentials; selection: SubscriptionSelection;
}) {
  const id = randomUUID();
  const { plan, total } = calculateSubscriptionQuote(input.selection);
  await query(`INSERT INTO subscription_orders (id,email,company,manager_name,credentials,selection,seats,amount_kurus)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
  [id, input.email, input.company, input.managerName, input.credentials, input.selection, plan.seats, Math.round(total.gross * 100)]);
  return id;
}

export async function listSubscriptionOrders() {
  const { rows } = await query<Order>(`SELECT ${columns} FROM subscription_orders ORDER BY approved_at IS NOT NULL, created_at DESC LIMIT 100`);
  return rows.map(order => ({ ...order, createdAt: order.createdAt.toISOString(),
    approvedAt: order.approvedAt?.toISOString() ?? null, expiresAt: order.expiresAt?.toISOString() ?? null }));
}

export async function approveSubscriptionOrder(id: unknown, reference: unknown, amount: unknown, actor: string) {
  if (!isSubscriptionOrderId(id) || typeof reference !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N} ._/-]{2,99}$/u.test(reference.trim()) ||
    typeof amount !== 'string' || !/^\d{1,9}(?:[.,]\d{1,2})?$/.test(amount)) {
    throw new SubscriptionError(400, 'Geçerli bir ödeme referansı ve doğrulanmış tutar girin.');
  }
  const verifiedAmount = Math.round(Number(amount.replace(',', '.')) * 100);
  await ensureSchema();
  return transaction(async client => {
    const { rows: [order] } = await client.query<Order & { credentials: Credentials | null }>(
      `SELECT ${columns}, credentials FROM subscription_orders WHERE id = $1 FOR UPDATE`, [id]);
    if (!order) throw new SubscriptionError(404, 'Abonelik başvurusu bulunamadı.');
    if (order.approvedAt || !order.credentials) throw new SubscriptionError(409, 'Bu abonelik zaten açıldı.');
    if (verifiedAmount !== order.amountKurus) throw new SubscriptionError(400, 'Doğrulanan ödeme abonelik tutarıyla eşleşmiyor.');
    const tenantId = `sub-${order.id}`;
    await client.query('INSERT INTO trace_tenants (id,name) VALUES ($1,$2)', [tenantId, order.company]);
    const enabled = Object.fromEntries(storeModules.map(module => [module.id, order.selection.modules.includes(module.id)]));
    for (let index = 1; index <= order.selection.stores; index++) {
      const storeId = `${tenantId}-${index}`;
      const name = order.selection.stores === 1 ? order.company : `${order.company} · Mağaza ${index}`;
      await client.query('INSERT INTO stores (id,document) VALUES ($1,$2)', [storeId, { name }]);
      await client.query('INSERT INTO trace_stores (store_id,tenant_id) VALUES ($1,$2)', [storeId, tenantId]);
      await client.query('INSERT INTO subscription_stores VALUES ($1,$2)', [storeId, id]);
      await client.query('INSERT INTO store_operation_settings (store_id, document) VALUES ($1,$2)', [storeId, { enabled }]);
    }
    const storeId = `${tenantId}-1`;
    await client.query('INSERT INTO accounts (id, document) VALUES ($1,$2)', [order.email, {
      ...order.credentials, email: order.email, displayName: order.managerName,
      roles: ['manager'], storeId, active: true, canApprove: false,
    }]);
    await client.query(`UPDATE subscription_orders SET credentials = NULL, approved_at = now(), approved_by = $2,
      payment_reference = $3, expires_at = now() + CASE WHEN $4 = 'annual' THEN interval '1 year' ELSE interval '1 month' END
      WHERE id = $1`, [id, actor, reference.trim().toLowerCase(), order.selection.period]);
  });
}

type StoreSubscription = { plan: PlanId; modules: string[]; seats: number; active: boolean; tenantId: string };

export async function storeSubscription(storeId: string): Promise<StoreSubscription | undefined> {
  if (!storeId?.startsWith('sub-')) return;
  const { rows } = await query<StoreSubscription>(`
    SELECT o.selection->>'plan' AS plan, o.selection->'modules' AS modules, o.seats,
      COALESCE(o.expires_at > now(), false) AS active, 'sub-' || o.id AS "tenantId"
    FROM subscription_stores s JOIN subscription_orders o ON o.id = s.order_id WHERE s.store_id = $1`, [storeId]);
  return rows[0];
}

export async function demoStoreIds() {
  const { rows } = await query<{ id: string }>(
    'SELECT id FROM stores WHERE NOT EXISTS (SELECT 1 FROM subscription_stores WHERE store_id = stores.id)');
  return ['pilot', ...rows.map(row => row.id)];
}

export async function assertSubscriptionSeats(client: PoolClient, storeId: string | null) {
  if (!storeId?.startsWith('sub-')) return;
  const { rows: [subscription] } = await client.query<{ seats: number; active: boolean }>(`
    SELECT o.seats, COALESCE(o.expires_at > now(), false) AS active
    FROM subscription_stores s JOIN subscription_orders o ON o.id = s.order_id
    WHERE s.store_id = $1 FOR UPDATE OF o`, [storeId]);
  if (!subscription) return;
  if (!subscription.active) throw new SubscriptionError(403, 'Mağazanın aktif aboneliği gerekir.');
  const { rows: [result] } = await client.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM accounts WHERE store_id = $1 AND document->>'active' = 'true'", [storeId]);
  if (result.count > subscription.seats) {
    throw new SubscriptionError(409, `Bu pakette mağaza başına ${subscription.seats} etkin kullanıcı tanımlanabilir.`);
  }
}

export function subscriptionAllowsOperation(plan: PlanId | undefined, type: string) {
  if (!plan) return true;
  if (type === 'Cross-Dock') return false;
  if (['Teşhir', 'Sıcak Satış', 'Reçeteli Ürün'].includes(type)) return plan === 'pro' || plan === 'business';
  return plan !== 'start' || type === 'SKT';
}
