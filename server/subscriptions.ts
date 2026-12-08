import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { calculateSubscriptionQuote, maxSubscriptionStores, quoteKurus, type PlanId, type SubscriptionSelection } from '../lib/subscription-selection';
export { parseSubscriptionSelection, subscriptionSelectionHref } from '../lib/subscription-selection';
export { mayManagePaidSubscriptions } from './subscription-access';
import { subscriptionAddOns, subscriptionPlans, trial } from '../lib/subscription-catalog';
import { storeModules } from '../lib/store-operations';
import { ensureSchema, query, transaction } from './database';
import { usdRate } from './exchange-rate';
import { ContactError, deleteContactMessage, markContactMessage } from './contact';
import { getPaymentSettings, isPaymentMethod, PaymentError, savePaymentSettings, type PaymentMethod } from './payments';

export class SubscriptionError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

type Credentials = { salt: string; passwordHash: string };
export type SubscriptionKind = 'paid' | 'trial';
type Order = {
  id: string; kind: SubscriptionKind; email: string; company: string; managerName: string; selection: SubscriptionSelection;
  requestedSelection: SubscriptionSelection | null; requestedKurus: number | null; seats: number; amountKurus: number; createdAt: Date;
  approvedAt: Date | null; expiresAt: Date | null; active: boolean; activeUsers: number; paidKurus: number;
  paymentNotice: { payerName: string; note: string; notifiedAt: string } | null;
};
const columns = `id, kind, email, company, manager_name AS "managerName", selection, requested_selection AS "requestedSelection",
  requested_kurus AS "requestedKurus", seats, amount_kurus AS "amountKurus", created_at AS "createdAt", approved_at AS "approvedAt", expires_at AS "expiresAt",
  payment_notice AS "paymentNotice"`;
export const isSubscriptionOrderId = (value: unknown) =>
  typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);

/** The package a free trial starts with; billing begins after the trial with this package's monthly price. */
export const trialSelection: SubscriptionSelection = { plan: 'core', period: 'monthly', stores: trial.stores, modules: [] };
/** A renewal without a fixed quote may differ this much from today's amount, because the transfer was made at another day's rate. */
const renewalTolerance = 0.05;

export async function submitSubscriptionOrder(input: {
  email: string; company: string; managerName: string; credentials: Credentials; selection: SubscriptionSelection; kind?: SubscriptionKind;
}) {
  const id = randomUUID();
  const kind = input.kind ?? 'paid';
  const selection = kind === 'trial' ? trialSelection : input.selection;
  const seats = kind === 'trial' ? trial.seats : calculateSubscriptionQuote(selection).plan.seats;
  await query(`INSERT INTO subscription_orders (id,kind,email,company,manager_name,credentials,selection,seats,amount_kurus)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
  [id, kind, input.email, input.company, input.managerName, input.credentials, selection, seats, quoteKurus(selection, await usdRate())]);
  return id;
}

export async function orderIdForEmail(email: string) {
  const { rows: [order] } = await query<{ id: string }>('SELECT id FROM subscription_orders WHERE email = $1', [email]);
  return order?.id ?? null;
}

/** An existing customer (for example after the trial) asks for a package; it opens once the payment is recorded. */
export async function requestPackageChange(id: string, selection: SubscriptionSelection) {
  // Sending the same request again after reporting the transfer keeps the amount that was paid.
  await query(`UPDATE subscription_orders SET requested_selection = $2, requested_kurus = CASE
    WHEN payment_notice IS NOT NULL AND requested_selection = $2::jsonb THEN COALESCE(requested_kurus, $3) ELSE $3 END WHERE id = $1`,
    [id, selection, quoteKurus(selection, await usdRate())]);
}

export async function listSubscriptionOrders() {
  const { rows } = await query<Order>(`SELECT ${columns}, COALESCE(expires_at > now(), false) AS active,
      (SELECT count(*)::int FROM accounts a JOIN subscription_stores s ON s.store_id = a.store_id
        WHERE s.order_id = o.id AND a.document->>'active' = 'true' AND NOT (a.document->'roles' ? 'company')) AS "activeUsers",
      (SELECT COALESCE(sum(amount_kurus), 0)::int FROM subscription_payments p WHERE p.order_id = o.id) AS "paidKurus"
    FROM subscription_orders o ORDER BY approved_at IS NOT NULL, requested_selection IS NULL, created_at DESC LIMIT 500`);
  return rows.map(order => ({ ...order, createdAt: order.createdAt.toISOString(),
    approvedAt: order.approvedAt?.toISOString() ?? null, expiresAt: order.expiresAt?.toISOString() ?? null }));
}

async function lockOrder(client: PoolClient, id: unknown) {
  if (!isSubscriptionOrderId(id)) throw new SubscriptionError(400, 'Geçersiz abonelik numarası.');
  const { rows: [order] } = await client.query<Order & { credentials: Credentials | null }>(
    `SELECT ${columns}, credentials FROM subscription_orders WHERE id = $1 FOR UPDATE`, [id]);
  if (!order) throw new SubscriptionError(404, 'Abonelik başvurusu bulunamadı.');
  return order;
}

async function provisionStores(client: PoolClient, order: Pick<Order, 'id' | 'company'>, from: number, to: number, modules: string[]) {
  const tenantId = `sub-${order.id}`;
  const enabled = Object.fromEntries(storeModules.map(module => [module.id, modules.includes(module.id)]));
  for (let index = from; index <= to; index++) {
    const storeId = `${tenantId}-${index}`;
    const name = to === 1 ? order.company : `${order.company} · Mağaza ${index}`;
    await client.query('INSERT INTO stores (id,document) VALUES ($1,$2)', [storeId, { name }]);
    await client.query('INSERT INTO trace_stores (store_id,tenant_id) VALUES ($1,$2)', [storeId, tenantId]);
    await client.query('INSERT INTO subscription_stores VALUES ($1,$2)', [storeId, order.id]);
    await client.query('INSERT INTO store_operation_settings (store_id, document) VALUES ($1,$2)', [storeId, { enabled }]);
  }
}

/** Creates the company, its stores and the company admin account of a newly approved order. */
async function openOrder(client: PoolClient, order: Order & { credentials: Credentials | null }) {
  if (order.approvedAt || !order.credentials) throw new SubscriptionError(409, 'Bu abonelik zaten açıldı.');
  const tenantId = `sub-${order.id}`;
  await client.query('INSERT INTO trace_tenants (id,name) VALUES ($1,$2)', [tenantId, order.company]);
  await provisionStores(client, order, 1, order.selection.stores, order.selection.modules);
  await client.query('INSERT INTO accounts (id, document) VALUES ($1,$2)', [order.email, {
    ...order.credentials, email: order.email, displayName: order.managerName,
    roles: ['company'], storeId: `${tenantId}-1`, tenantId, active: true, canApprove: false,
  }]);
}

function verifiedPayment(reference: unknown, amount: unknown) {
  if (typeof reference !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N} ._/-]{2,99}$/u.test(reference.trim()) ||
    typeof amount !== 'string' || !/^\d{1,9}(?:[.,]\d{1,2})?$/.test(amount)) {
    throw new SubscriptionError(400, 'Geçerli bir ödeme referansı ve doğrulanmış tutar girin.');
  }
  return { reference: reference.trim().toLowerCase(), amountKurus: Math.round(Number(amount.replace(',', '.')) * 100) };
}

const paymentMethod = (value: unknown): PaymentMethod => value === undefined ? 'bank_transfer' : isPaymentMethod(value) ? value
  : (() => { throw new SubscriptionError(400, 'Geçerli bir ödeme yöntemi seçin.'); })();

/** Every recorded payment keeps its method; bank transfers are tied to the IBAN set in the payment settings. */
async function insertPayment(client: PoolClient, orderId: string, payment: { reference: string; amountKurus: number },
  period: string, actor: string, method: PaymentMethod) {
  const { rows: [duplicate] } = await client.query('SELECT 1 FROM subscription_payments WHERE reference = $1', [payment.reference]);
  if (duplicate) throw new SubscriptionError(409, 'Bu ödeme referansı daha önce kaydedildi.');
  const iban = method === 'bank_transfer' ? (await getPaymentSettings(client)).iban || null : null;
  await client.query(`INSERT INTO subscription_payments (id, order_id, amount_kurus, reference, period, recorded_by, method, account_iban)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [randomUUID(), orderId, payment.amountKurus, payment.reference, period, actor, method, iban]);
}

const periodInterval = `CASE WHEN $2 = 'annual' THEN interval '1 year' ELSE interval '1 month' END`;

/** Opens a paid order after its payment is verified (the existing approval flow). */
export async function approveSubscriptionOrder(id: unknown, reference: unknown, amount: unknown, actor: string, method?: unknown) {
  const payment = verifiedPayment(reference, amount);
  const via = paymentMethod(method);
  await ensureSchema();
  return transaction(async client => {
    const order = await lockOrder(client, id);
    if (order.kind !== 'paid') throw new SubscriptionError(400, 'Deneme başvurusu ödeme olmadan onaylanır.');
    if (payment.amountKurus !== order.amountKurus) throw new SubscriptionError(400, 'Doğrulanan ödeme abonelik tutarıyla eşleşmiyor.');
    await openOrder(client, order);
    await insertPayment(client, order.id, payment, order.selection.period, actor, via);
    await client.query(`UPDATE subscription_orders SET credentials = NULL, approved_at = now(), approved_by = $3, payment_notice = NULL,
      payment_reference = $4, expires_at = now() + ${periodInterval} WHERE id = $1`,
    [order.id, order.selection.period, actor, payment.reference]);
  });
}

/** Starts a free trial: no payment, access for the trial period, billing afterwards. */
export async function approveTrialOrder(id: unknown, actor: string) {
  await ensureSchema();
  return transaction(async client => {
    const order = await lockOrder(client, id);
    if (order.kind !== 'trial') throw new SubscriptionError(400, 'Ücretli paketler ödeme doğrulandıktan sonra açılır.');
    await openOrder(client, order);
    await client.query(`UPDATE subscription_orders SET credentials = NULL, approved_at = now(), approved_by = $2,
      expires_at = now() + make_interval(days => $3) WHERE id = $1`, [order.id, actor, trial.days]);
  });
}

/** Records a payment for an open subscription: it becomes paid and runs for one more billing period. */
export async function recordSubscriptionPayment(id: unknown, reference: unknown, amount: unknown, actor: string, method?: unknown) {
  const payment = verifiedPayment(reference, amount);
  const via = paymentMethod(method);
  const rate = await usdRate();
  await ensureSchema();
  return transaction(async client => {
    const order = await lockOrder(client, id);
    if (!order.approvedAt) throw new SubscriptionError(409, 'Önce başvuruyu onaylayın.');
    const selection = order.requestedSelection ?? order.selection;
    const quoted = order.requestedSelection ? order.requestedKurus : null;
    const expected = quoted ?? quoteKurus(selection, rate);
    if (Math.abs(payment.amountKurus - expected) > (quoted === null ? expected * renewalTolerance : 0)) {
      throw new SubscriptionError(400, `Doğrulanan ödeme paket tutarıyla (${(expected / 100).toFixed(2)} TL) eşleşmiyor.`);
    }
    if (order.requestedSelection) await applySelection(client, order, selection, payment.amountKurus);
    await insertPayment(client, order.id, payment, selection.period, actor, via);
    await client.query(`UPDATE subscription_orders SET kind = 'paid', requested_selection = NULL, requested_kurus = NULL,
      payment_notice = NULL, amount_kurus = $3,
      expires_at = GREATEST(COALESCE(expires_at, now()), now()) + ${periodInterval} WHERE id = $1`, [order.id, selection.period, payment.amountKurus]);
  });
}

async function applySelection(client: PoolClient, order: Order, selection: SubscriptionSelection, amountKurus: number, seats?: number) {
  if (selection.stores < order.selection.stores) throw new SubscriptionError(400, 'Mağaza sayısı azaltılamaz.');
  await provisionStores(client, order, order.selection.stores + 1, selection.stores, selection.modules);
  const enabled = Object.fromEntries(storeModules.map(module => [module.id, selection.modules.includes(module.id)]));
  await client.query(`UPDATE store_operation_settings SET document = jsonb_set(document, '{enabled}', $2::jsonb)
    WHERE store_id IN (SELECT store_id FROM subscription_stores WHERE order_id = $1)`, [order.id, JSON.stringify(enabled)]);
  await client.query('UPDATE subscription_orders SET selection = $2, seats = $3, amount_kurus = $4 WHERE id = $1',
    [order.id, selection, seats ?? calculateSubscriptionQuote(selection).plan.seats, amountKurus]);
}

function packageInput(body: Record<string, unknown>): { selection: SubscriptionSelection; seats: number } {
  const plan = subscriptionPlans.find(option => option.id === body.plan);
  const modules = Array.isArray(body.modules) ? [...new Set(body.modules)] : null;
  const { period, stores, seats } = body;
  if (!plan || (period !== 'monthly' && period !== 'annual') || !Number.isInteger(stores) || (stores as number) < 1 ||
    (stores as number) > maxSubscriptionStores || !Number.isInteger(seats) || (seats as number) < 1 || (seats as number) > 500 ||
    !modules || modules.some(id => !subscriptionAddOns.some(option => option.id === id))) {
    throw new SubscriptionError(400, 'Paket, dönem, mağaza, kullanıcı ve modül bilgilerini kontrol edin.');
  }
  return { selection: { plan: plan.id, period, stores: stores as number, modules: modules as string[] }, seats: seats as number };
}

/** Super admin sets a member's package directly (for example to widen a trial). */
export async function updateSubscriptionPackage(id: unknown, body: Record<string, unknown>) {
  const { selection, seats } = packageInput(body);
  const amountKurus = quoteKurus(selection, await usdRate());
  await ensureSchema();
  return transaction(async client => {
    const order = await lockOrder(client, id);
    if (!order.approvedAt) {
      await client.query('UPDATE subscription_orders SET selection = $2, seats = $3, amount_kurus = $4 WHERE id = $1',
        [order.id, selection, seats, amountKurus]);
      return;
    }
    await applySelection(client, order, selection, amountKurus, seats);
  });
}

export async function extendSubscription(id: unknown, days: unknown) {
  if (!isSubscriptionOrderId(id) || !Number.isInteger(days) || (days as number) < 1 || (days as number) > 366) {
    throw new SubscriptionError(400, 'Uzatma süresi 1–366 gün olmalıdır.');
  }
  const { rowCount } = await query(`UPDATE subscription_orders SET expires_at = GREATEST(expires_at, now()) + make_interval(days => $2)
    WHERE id = $1 AND approved_at IS NOT NULL`, [id, days]);
  if (!rowCount) throw new SubscriptionError(404, 'Açık abonelik bulunamadı.');
}

export async function suspendSubscription(id: unknown) {
  if (!isSubscriptionOrderId(id)) throw new SubscriptionError(400, 'Geçersiz abonelik numarası.');
  const { rowCount } = await query('UPDATE subscription_orders SET expires_at = now() WHERE id = $1 AND approved_at IS NOT NULL', [id]);
  if (!rowCount) throw new SubscriptionError(404, 'Açık abonelik bulunamadı.');
}

export async function addExpense(body: Record<string, unknown>, actor: string) {
  const { spentOn, category, description, amount } = body;
  const text = (value: unknown, max: number) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
  if (typeof spentOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(spentOn) || Number.isNaN(Date.parse(spentOn)) ||
    !text(category, 60) || !text(description, 200) || typeof amount !== 'string' || !/^\d{1,9}(?:[.,]\d{1,2})?$/.test(amount) ||
    Number(amount.replace(',', '.')) <= 0) {
    throw new SubscriptionError(400, 'Tarih, kategori, açıklama ve tutarı kontrol edin.');
  }
  await query(`INSERT INTO business_expenses (id, spent_on, category, description, amount_kurus, created_by)
    VALUES ($1,$2,$3,$4,$5,$6)`, [randomUUID(), spentOn, (category as string).trim(), (description as string).trim(),
    Math.round(Number(amount.replace(',', '.')) * 100), actor]);
}

export async function deleteExpense(id: unknown) {
  if (!isSubscriptionOrderId(id)) throw new SubscriptionError(400, 'Geçersiz gider kaydı.');
  await query('DELETE FROM business_expenses WHERE id = $1', [id]);
}

/** Income (recorded payments, VAT included) against expenses for one year, month by month. */
export async function financeReport(year: number) {
  const [income, expenses, list, status] = await Promise.all([
    query<{ month: number; kurus: number }>(`SELECT extract(month FROM paid_at AT TIME ZONE 'Europe/Istanbul')::int AS month,
      sum(amount_kurus)::bigint::float8 AS kurus FROM subscription_payments
      WHERE extract(year FROM paid_at AT TIME ZONE 'Europe/Istanbul') = $1 GROUP BY 1`, [year]),
    query<{ month: number; kurus: number }>(`SELECT extract(month FROM spent_on)::int AS month, sum(amount_kurus)::bigint::float8 AS kurus
      FROM business_expenses WHERE extract(year FROM spent_on) = $1 GROUP BY 1`, [year]),
    query<{ id: string; spentOn: string; category: string; description: string; amountKurus: number }>(`SELECT id,
      to_char(spent_on, 'YYYY-MM-DD') AS "spentOn", category, description, amount_kurus AS "amountKurus"
      FROM business_expenses WHERE extract(year FROM spent_on) = $1 ORDER BY spent_on DESC, created_at DESC LIMIT 300`, [year]),
    query<{ paid: number; trials: number; expired: number; pending: number; mrr: number }>(`SELECT
      count(*) FILTER (WHERE kind = 'paid' AND expires_at > now())::int AS paid,
      count(*) FILTER (WHERE kind = 'trial' AND expires_at > now())::int AS trials,
      count(*) FILTER (WHERE approved_at IS NOT NULL AND expires_at <= now())::int AS expired,
      count(*) FILTER (WHERE approved_at IS NULL OR requested_selection IS NOT NULL)::int AS pending,
      COALESCE(sum(CASE WHEN selection->>'period' = 'annual' THEN amount_kurus / 12.0 ELSE amount_kurus END)
        FILTER (WHERE kind = 'paid' AND expires_at > now()), 0)::float8 AS mrr
      FROM subscription_orders`),
  ]);
  const months = Array.from({ length: 12 }, (_, index) => {
    const gross = income.rows.find(row => row.month === index + 1)?.kurus ?? 0;
    const net = Math.round(gross * 100 / 120);
    const expense = expenses.rows.find(row => row.month === index + 1)?.kurus ?? 0;
    return { month: index + 1, gross, vat: gross - net, net, expense, profit: net - expense };
  });
  return { year, months, expenses: list.rows, status: status.rows[0] };
}

type StoreSubscription = { plan: PlanId; modules: string[]; seats: number; active: boolean; tenantId: string;
  trial: boolean; expiresAt: string | null };

export async function storeSubscription(storeId: string): Promise<StoreSubscription | undefined> {
  if (!storeId?.startsWith('sub-')) return;
  const { rows: [row] } = await query<Omit<StoreSubscription, 'expiresAt'> & { expiresAt: Date | null }>(`
    SELECT o.selection->>'plan' AS plan, o.selection->'modules' AS modules, o.seats,
      COALESCE(o.expires_at > now(), false) AS active, 'sub-' || o.id AS "tenantId",
      o.kind = 'trial' AS trial, o.expires_at AS "expiresAt"
    FROM subscription_stores s JOIN subscription_orders o ON o.id = s.order_id WHERE s.store_id = $1`, [storeId]);
  return row && { ...row, expiresAt: row.expiresAt?.toISOString() ?? null };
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
    "SELECT count(*)::int AS count FROM accounts WHERE store_id = $1 AND document->>'active' = 'true' AND NOT (document->'roles' ? 'company')", [storeId]);
  if (result.count > subscription.seats) {
    throw new SubscriptionError(409, `Bu pakette mağaza başına ${subscription.seats} etkin kullanıcı tanımlanabilir.`);
  }
}

/** The cheapest package that includes an operation, shown on locked features. */
export function requiredPlanForOperation(type: string) {
  return ['Teşhir', 'Sıcak Satış', 'Reçeteli Ürün'].includes(type) ? 'MuPro' : 'MuCore';
}

export function subscriptionAllowsOperation(plan: PlanId | undefined, type: string) {
  if (!plan) return true;
  if (type === 'Cross-Dock') return false;
  if (['Teşhir', 'Sıcak Satış', 'Reçeteli Ürün'].includes(type)) return plan === 'pro' || plan === 'business';
  return plan !== 'start' || type === 'SKT';
}

/** Super admin actions (subscriptions, expenses, contact messages). Returns false for other paths. */
export async function handleSuperAdminAction(path: string, body: Record<string, unknown>, actor: string) {
  try {
    return await superAdminAction(path, body, actor);
  } catch (error) {
    if (error instanceof ContactError || error instanceof PaymentError) throw new SubscriptionError(error.status, error.message);
    throw error;
  }
}

async function superAdminAction(path: string, body: Record<string, unknown>, actor: string) {
  switch (path) {
    case '/api/admin/subscription-orders/approve':
      if (body.confirmed !== true) throw new SubscriptionError(400, 'Ödeme kaydını doğrulayın.');
      await approveSubscriptionOrder(body.id, body.reference, body.amount, actor, body.method); return true;
    case '/api/admin/subscription-orders/trial':
      await approveTrialOrder(body.id, actor); return true;
    case '/api/admin/subscription-orders/payment':
      if (body.confirmed !== true) throw new SubscriptionError(400, 'Ödeme kaydını doğrulayın.');
      await recordSubscriptionPayment(body.id, body.reference, body.amount, actor, body.method); return true;
    case '/api/admin/payment-settings':
      await savePaymentSettings(body, actor); return true;
    case '/api/admin/subscription-orders/package':
      await updateSubscriptionPackage(body.id, body); return true;
    case '/api/admin/subscription-orders/extend':
      await extendSubscription(body.id, body.days); return true;
    case '/api/admin/subscription-orders/suspend':
      await suspendSubscription(body.id); return true;
    case '/api/admin/expenses':
      await addExpense(body, actor); return true;
    case '/api/admin/expenses/delete':
      await deleteExpense(body.id); return true;
    case '/api/admin/contact-messages/read':
      await markContactMessage(body.id, body.read); return true;
    case '/api/admin/contact-messages/delete':
      await deleteContactMessage(body.id); return true;
    default:
      return false;
  }
}
