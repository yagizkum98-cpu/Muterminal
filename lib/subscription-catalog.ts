import { storeModules } from './store-operations';

/** All package and add-on prices are in USD, per store and month, without VAT. Customers pay in TL at the current rate. */
export const subscriptionPlans = [
  { id: 'start', name: 'MuStart', price: 19, seats: 3, audience: 'Küçük mağazalar',
    features: ['Barkod sorgulama', 'Ürün kartı', 'SKT kontrolü', 'Temel işlem geçmişi'] },
  { id: 'core', name: 'MuCore', price: 39, seats: 8, audience: 'Günlük ürün operasyonları',
    features: ['MuStart özellikleri', 'MuBlock ve MuReturn', 'MuDifference', 'MuDecision ve MuLog', 'Yönetici onayı'] },
  { id: 'pro', name: 'MuPro', price: 69, seats: 20, audience: 'Büyüyen marketler',
    features: ['MuCore özellikleri', 'MuDisplay Lite, MuHotSale Lite ve MuRecipe Lite', 'Fotoğraflı kanıt', 'Gelişmiş raporlar'] },
  { id: 'business', name: 'MuBusiness', price: 119, seats: 50, audience: 'Yoğun operasyonlu mağazalar',
    features: ['MuPro özellikleri', 'MuTrace Lite', 'CSV veri aktarımı', 'Gelişmiş yetkiler', 'Öncelikli destek'] },
] as const;

const prices = {
  temperature: 5, cashier: 7, warehouse: 8, price: 5, 'heat-map': 6,
  'cold-chain': 6, queue: 5, 'pos-check': 4, shelf: 4, waste: 5,
  task: 4, cleaning: 3, equipment: 4, receiving: 6, shift: 3, energy: 4, safety: 4,
  label: 4, 'shelf-count': 5,
} as const;

export const subscriptionAddOns = storeModules.map(module => ({
  id: module.id, name: module.name, description: module.description, price: prices[module.id as keyof typeof prices],
}));

export const annualDiscount = 20;
export const vatRate = 20;
export const trial = { days: 30, seats: 3, stores: 1 };
export const enterpriseFeatures = ['Merkezi yönetim', 'Çok mağazalı raporlama', 'Özel entegrasyon', 'Kurumsal destek'];

const currencyFormat = new Intl.NumberFormat('tr-TR', {
  minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: 'stripIfInteger',
});

/** TL amounts: what customers pay and what the finance reports show. */
export const formatSubscriptionPrice = (amount: number) => `${currencyFormat.format(amount)} TL`;
export const formatUsd = (amount: number) => `$${currencyFormat.format(amount)}`;

/** TL for one USD and the day of the Central Bank bulletin (YYYY-MM-DD). */
export type UsdRate = { rate: number; date: string };

function priceBreakdown(netKurus: number) {
  const vatKurus = Math.round(netKurus * vatRate / 100);
  return { net: netKurus / 100, vat: vatKurus / 100, gross: (netKurus + vatKurus) / 100 };
}

/** Converts a net USD amount to whole lira; VAT is calculated on the rounded amount, as on the invoice. */
export const inTry = (netUsd: number, { rate }: UsdRate) => priceBreakdown(Math.round(netUsd * rate) * 100);

/** Splits a TL amount that was fixed with VAT included. */
export function grossBreakdown(grossKurus: number) {
  const netKurus = Math.round(grossKurus * 100 / (100 + vatRate));
  return { net: netKurus / 100, vat: (grossKurus - netKurus) / 100, gross: grossKurus / 100 };
}

/** Net USD totals of one package or add-on. The annual price is a whole dollar amount per store, rounded down so the discount always holds. */
export function subscriptionTotals(monthlyRate: number, stores = 1) {
  return { monthly: monthlyRate * stores, annual: Math.floor(monthlyRate * 12 * (100 - annualDiscount) / 100) * stores };
}
