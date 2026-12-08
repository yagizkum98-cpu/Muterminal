import { storeModules } from './store-operations';

/** All package and add-on prices are in USD, per store and month, without VAT. Customers pay in TL at the current rate. */
export const subscriptionPlans = [
  { id: 'start', name: 'MuStart', price: 19.40, seats: 3, audience: 'Küçük mağazalar',
    features: ['Barkod sorgulama', 'Ürün kartı', 'SKT kontrolü', 'Temel işlem geçmişi'] },
  { id: 'core', name: 'MuCore', price: 39, seats: 8, audience: 'Günlük ürün operasyonları',
    features: ['MuStart özellikleri', 'MuBlock ve MuReturn', 'MuDifference', 'MuDecision ve MuLog', 'Yönetici onayı'] },
  { id: 'pro', name: 'MuPro', price: 68.40, seats: 20, audience: 'Büyüyen marketler',
    features: ['MuCore özellikleri', 'MuDisplay Lite, MuHotSale Lite ve MuRecipe Lite', 'Fotoğraflı kanıt', 'Gelişmiş raporlar'] },
  { id: 'business', name: 'MuBusiness', price: 117.41, seats: 50, audience: 'Yoğun operasyonlu mağazalar',
    features: ['MuPro özellikleri', 'MuTrace Lite', 'CSV veri aktarımı', 'Gelişmiş yetkiler', 'Öncelikli destek'] },
] as const;

const prices = {
  temperature: 4.88, cashier: 6.84, warehouse: 7.82, price: 4.88, 'heat-map': 5.86,
  'cold-chain': 5.86, queue: 4.88, 'pos-check': 3.90, shelf: 3.90, waste: 4.88,
  task: 3.90, cleaning: 2.92, equipment: 3.90, receiving: 5.86, shift: 2.92, energy: 3.90, safety: 3.90,
  label: 3.90, 'shelf-count': 4.88,
} as const;

export const subscriptionAddOns = storeModules.map(module => ({
  id: module.id, name: module.name, description: module.description, price: prices[module.id as keyof typeof prices],
}));

export const annualDiscount = 20;
export const vatRate = 20;
export const trial = { days: 30, seats: 3, stores: 1 };
export const enterpriseFeatures = ['Merkezi yönetim', 'Çok mağazalı raporlama', 'Özel entegrasyon', 'Kurumsal destek'];

const currencyFormat = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** TL amounts: what customers pay and what the finance reports show. */
export const formatSubscriptionPrice = (amount: number) => `${currencyFormat.format(amount)} TL`;
export const formatUsd = (amount: number) => `$${currencyFormat.format(amount)}`;

/** TL for one USD and the day of the Central Bank bulletin (YYYY-MM-DD). */
export type UsdRate = { rate: number; date: string };

function priceBreakdown(netKurus: number) {
  const vatKurus = Math.round(netKurus * vatRate / 100);
  return { net: netKurus / 100, vat: vatKurus / 100, gross: (netKurus + vatKurus) / 100 };
}

/** Converts a net USD amount; VAT is calculated on the rounded TL amount, as on the invoice. */
export const inTry = (netUsd: number, { rate }: UsdRate) => priceBreakdown(Math.round(netUsd * rate * 100));

/** Splits a TL amount that was fixed with VAT included. */
export function grossBreakdown(grossKurus: number) {
  const netKurus = Math.round(grossKurus * 100 / (100 + vatRate));
  return { net: netKurus / 100, vat: (grossKurus - netKurus) / 100, gross: grossKurus / 100 };
}

/** Net USD totals. */
export function subscriptionTotals(monthlyRate: number, stores = 1) {
  const monthlyCents = Math.round(monthlyRate * 100) * stores;
  return { monthly: monthlyCents / 100, annual: Math.round(monthlyCents * 12 * (100 - annualDiscount) / 100) / 100 };
}
