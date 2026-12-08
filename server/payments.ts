import type { PoolClient } from 'pg';
import { grossBreakdown } from '../lib/subscription-catalog';
import { quoteKurus, type SubscriptionSelection } from '../lib/subscription-selection';
import { query } from './database';
import { usdRate } from './exchange-rate';

export class PaymentError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

import { isPaymentMethod, paymentMethods } from '../lib/payment-methods';
export { isPaymentMethod, paymentMethods, type PaymentMethod } from '../lib/payment-methods';

/**
 * Card providers become selectable once the agreement is signed and their credentials are set
 * as environment variables. The provider's own checkout (token request and signed callback)
 * plugs in here; until then card payments are not offered to customers.
 */
export const cardProviders = {
  paytr: { name: 'PayTR', configured: () => Boolean(process.env.PAYTR_MERCHANT_ID && process.env.PAYTR_MERCHANT_KEY && process.env.PAYTR_MERCHANT_SALT) },
  iyzico: { name: 'iyzico', configured: () => Boolean(process.env.IYZICO_API_KEY && process.env.IYZICO_SECRET_KEY) },
} as const;

export type PaymentSettings = {
  bankName: string; accountHolder: string; iban: string;
  methods: { bank_transfer: boolean; paytr: boolean; iyzico: boolean };
};
const emptySettings: PaymentSettings = { bankName: '', accountHolder: '', iban: '', methods: { bank_transfer: true, paytr: false, iyzico: false } };

export function normalizeIban(value: string) {
  return value.replace(/\s+/g, '').toUpperCase();
}

/** ISO 13616 check digits (mod 97); Turkish IBANs are 26 characters. */
export function validIban(value: string) {
  const iban = normalizeIban(value);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban) || (iban.startsWith('TR') && iban.length !== 26)) return false;
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, letter => String(letter.charCodeAt(0) - 55));
  let remainder = 0;
  for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  return remainder === 1;
}

export const formatIban = (iban: string) => normalizeIban(iban).replace(/(.{4})/g, '$1 ').trim();

export async function getPaymentSettings(client?: PoolClient): Promise<PaymentSettings> {
  const sql = `SELECT document FROM payment_settings WHERE id = 'default'`;
  const { rows: [row] } = await (client ? client.query<{ document: Partial<PaymentSettings> }>(sql) : query<{ document: Partial<PaymentSettings> }>(sql));
  return { ...emptySettings, ...row?.document, methods: { ...emptySettings.methods, ...row?.document?.methods } };
}

export async function savePaymentSettings(body: Record<string, unknown>, actor: string) {
  const text = (value: unknown, max: number) => typeof value === 'string' && value.trim().length <= max ? value.trim() : null;
  const bankName = text(body.bankName, 100);
  const accountHolder = text(body.accountHolder, 150);
  const iban = typeof body.iban === 'string' ? normalizeIban(body.iban) : null;
  const methods = body.methods as Record<string, unknown> | undefined;
  if (bankName === null || accountHolder === null || iban === null || !methods ||
    !['bank_transfer', 'paytr', 'iyzico'].every(key => typeof methods[key] === 'boolean')) {
    throw new PaymentError(400, 'Ödeme ayarlarını kontrol edin.');
  }
  if (methods.bank_transfer && (!bankName || !accountHolder || !validIban(iban))) {
    throw new PaymentError(400, 'Havale/EFT için banka adı, hesap sahibi ve geçerli bir IBAN girin.');
  }
  if (iban && !validIban(iban)) throw new PaymentError(400, 'IBAN geçerli değil.');
  const document: PaymentSettings = { bankName, accountHolder, iban, methods: {
    bank_transfer: methods.bank_transfer as boolean, paytr: methods.paytr as boolean, iyzico: methods.iyzico as boolean,
  } };
  await query(`INSERT INTO payment_settings (id, document, updated_by) VALUES ('default', $1, $2)
    ON CONFLICT (id) DO UPDATE SET document = EXCLUDED.document, updated_by = EXCLUDED.updated_by, updated_at = clock_timestamp()`,
  [document, actor]);
}

/** Customer-facing methods: bank transfer once an IBAN is set; card providers once enabled and configured. */
export function availableMethods(settings: PaymentSettings) {
  return {
    bankTransfer: settings.methods.bank_transfer && validIban(settings.iban),
    cards: (Object.keys(cardProviders) as (keyof typeof cardProviders)[])
      .filter(id => settings.methods[id] && cardProviders[id].configured()).map(id => ({ id, name: cardProviders[id].name })),
  };
}

export const paymentCode = (orderId: string) => `MT-${orderId.slice(0, 8).toUpperCase()}`;

type PayableRow = { id: string; kind: string; company: string; selection: SubscriptionSelection;
  requestedSelection: SubscriptionSelection | null; requestedKurus: number | null; amountKurus: number; approvedAt: Date | null; expiresAt: Date | null;
  paymentNotice: { payerName: string; note: string; notifiedAt: string } | null };

/** What the customer still has to pay for an order (a new package or a requested change). */
export async function payableOrder(id: string) {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)) return null;
  const { rows: [order] } = await query<PayableRow>(`SELECT id, kind, company, selection, requested_selection AS "requestedSelection", requested_kurus AS "requestedKurus",
      amount_kurus AS "amountKurus", approved_at AS "approvedAt", expires_at AS "expiresAt", payment_notice AS "paymentNotice"
    FROM subscription_orders WHERE id = $1`, [id]);
  if (!order) return null;
  const selection = order.approvedAt ? order.requestedSelection : order.kind === 'paid' ? order.selection : null;
  // The TL amount was fixed when the order or request was sent, so it does not move while the customer pays.
  const total = selection ? grossBreakdown(order.approvedAt ? order.requestedKurus ?? quoteKurus(selection, await usdRate()) : order.amountKurus) : null;
  return {
    id: order.id, company: order.company, code: paymentCode(order.id), selection, total,
    due: Boolean(selection), notice: order.paymentNotice,
    active: Boolean(order.expiresAt && order.expiresAt > new Date()),
  };
}

export async function submitPaymentNotice(fields: URLSearchParams) {
  const id = fields.get('siparis') ?? '';
  const payerName = fields.get('payerName')?.trim() ?? '';
  const note = fields.get('note')?.trim() ?? '';
  if (!payerName || payerName.length > 150 || note.length > 500 || payerName.includes('\u0000') || note.includes('\u0000')) {
    throw new PaymentError(400, 'Gönderen adını kontrol edin.');
  }
  const order = await payableOrder(id);
  if (!order?.due) throw new PaymentError(404, 'Ödeme bekleyen sipariş bulunamadı.');
  await query('UPDATE subscription_orders SET payment_notice = $2 WHERE id = $1',
    [id, { method: 'bank_transfer', payerName, note, notifiedAt: new Date().toISOString() }]);
  return id;
}

/** Live revenue for the super admin console: today, this month, by method and the latest payments. */
export async function liveRevenue() {
  const zone = `'Europe/Istanbul'`;
  const [totals, methods, recent, notices] = await Promise.all([
    query<{ today: number; month: number; year: number; count: number }>(`SELECT
      COALESCE(sum(amount_kurus) FILTER (WHERE (paid_at AT TIME ZONE ${zone})::date = (now() AT TIME ZONE ${zone})::date), 0)::float8 AS today,
      COALESCE(sum(amount_kurus) FILTER (WHERE date_trunc('month', paid_at AT TIME ZONE ${zone}) = date_trunc('month', now() AT TIME ZONE ${zone})), 0)::float8 AS month,
      COALESCE(sum(amount_kurus) FILTER (WHERE date_trunc('year', paid_at AT TIME ZONE ${zone}) = date_trunc('year', now() AT TIME ZONE ${zone})), 0)::float8 AS year,
      count(*)::int AS count FROM subscription_payments`),
    query<{ method: string; kurus: number }>(`SELECT method, sum(amount_kurus)::float8 AS kurus FROM subscription_payments
      WHERE date_trunc('month', paid_at AT TIME ZONE ${zone}) = date_trunc('month', now() AT TIME ZONE ${zone}) GROUP BY method ORDER BY 2 DESC`),
    query<{ id: string; company: string; amountKurus: number; method: string; accountIban: string | null; paidAt: Date }>(`SELECT p.id,
      o.company, p.amount_kurus AS "amountKurus", p.method, p.account_iban AS "accountIban", p.paid_at AS "paidAt"
      FROM subscription_payments p JOIN subscription_orders o ON o.id = p.order_id ORDER BY p.paid_at DESC LIMIT 10`),
    query<{ count: number }>(`SELECT count(*)::int AS count FROM subscription_orders WHERE payment_notice IS NOT NULL`),
  ]);
  return {
    updatedAt: new Date().toISOString(), ...totals.rows[0], waitingNotices: notices.rows[0].count,
    methods: methods.rows.map(row => ({ ...row, label: isPaymentMethod(row.method) ? paymentMethods[row.method] : row.method })),
    recent: recent.rows.map(row => ({ ...row, paidAt: row.paidAt.toISOString(),
      label: isPaymentMethod(row.method) ? paymentMethods[row.method] : row.method })),
  };
}
