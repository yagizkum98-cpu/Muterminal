import { inTry, subscriptionAddOns, subscriptionPlans, subscriptionTotals, type UsdRate } from './subscription-catalog';

export const billingPeriods = { monthly: 'Aylık', annual: 'Yıllık' } as const;
export type BillingPeriod = keyof typeof billingPeriods;
export type PlanId = (typeof subscriptionPlans)[number]['id'];
export const maxSubscriptionStores = 50;

export type SubscriptionSelection = { plan: PlanId; period: BillingPeriod; stores: number; modules: string[] };

export function parseSubscriptionSelection(query: Record<string, string | string[] | undefined>): SubscriptionSelection | null {
  const plan = subscriptionPlans.find(option => option.id === query.plan);
  const { period, stores, module } = query;
  if (!plan || (period !== 'monthly' && period !== 'annual') ||
    typeof stores !== 'string' || !/^[1-9]\d?$/.test(stores) || Number(stores) > maxSubscriptionStores) return null;
  const modules = Array.isArray(module) ? module : module === undefined ? [] : [module];
  if (modules.length > subscriptionAddOns.length || modules.some(id => !subscriptionAddOns.some(option => option.id === id))) return null;
  return { plan: plan.id, period, stores: Number(stores), modules: [...new Set(modules)] };
}

export function subscriptionSelectionHref(page: '/pricing' | '/checkout' | '/register', selection: SubscriptionSelection) {
  const query = new URLSearchParams({ plan: selection.plan, period: selection.period, stores: String(selection.stores) });
  if (page === '/register') query.set('subscription', '1');
  for (const id of selection.modules) query.append('module', id);
  return `${page}?${query}`;
}

export function calculateSubscriptionQuote(selection: SubscriptionSelection) {
  const plan = subscriptionPlans.find(option => option.id === selection.plan)!;
  const modules = subscriptionAddOns.filter(module => selection.modules.includes(module.id));
  const subtotalPerStore = modules.reduce<number>((total, module) => total + module.price, plan.price);
  return { plan, modules, netUsd: subscriptionTotals(subtotalPerStore, selection.stores)[selection.period] };
}

/** The amount to pay in kuruş, VAT included. */
export const quoteKurus = (selection: SubscriptionSelection, rate: UsdRate) =>
  Math.round(inTry(calculateSubscriptionQuote(selection).netUsd, rate).gross * 100);
