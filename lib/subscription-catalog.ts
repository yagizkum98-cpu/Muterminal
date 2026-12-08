import { storeModules } from './store-operations';

export const subscriptionPlans = [
  { id: 'start', name: 'MuStart', price: 990, seats: 3, audience: 'Küçük mağazalar',
    features: ['Barkod sorgulama', 'Ürün kartı', 'SKT kontrolü', 'Temel işlem geçmişi'] },
  { id: 'core', name: 'MuCore', price: 1990, seats: 8, audience: 'Günlük ürün operasyonları',
    features: ['MuStart özellikleri', 'MuBlock ve MuReturn', 'MuDifference', 'MuDecision ve MuLog', 'Yönetici onayı'] },
  { id: 'pro', name: 'MuPro', price: 3490, seats: 20, audience: 'Büyüyen marketler',
    features: ['MuCore özellikleri', 'MuDisplay Lite, MuHotSale Lite ve MuRecipe Lite', 'Fotoğraflı kanıt', 'Gelişmiş raporlar'] },
  { id: 'business', name: 'MuBusiness', price: 5990, seats: 50, audience: 'Yoğun operasyonlu mağazalar',
    features: ['MuPro özellikleri', 'MuTrace Lite', 'CSV veri aktarımı', 'Gelişmiş yetkiler', 'Öncelikli destek'] },
] as const;

const prices = {
  temperature: 249, cashier: 349, warehouse: 399, price: 249, 'heat-map': 299,
  'cold-chain': 299, queue: 249, 'pos-check': 199, shelf: 199, waste: 249,
  task: 199, cleaning: 149, equipment: 199, receiving: 299, shift: 149, energy: 199, safety: 199,
  label: 199, 'shelf-count': 249,
} as const;

export const subscriptionAddOns = storeModules.map(module => ({
  id: module.id, name: module.name, description: module.description, price: prices[module.id as keyof typeof prices],
}));

export const annualDiscount = 20;
export const vatRate = 20;
export const trial = { days: 30, seats: 3, stores: 1 };
export const enterpriseFeatures = ['Merkezi yönetim', 'Çok mağazalı raporlama', 'Özel entegrasyon', 'Kurumsal destek'];

const currencyFormat = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatSubscriptionPrice = (amount: number) => `${currencyFormat.format(amount)} TL`;

function priceBreakdown(netKurus: number) {
  const vatKurus = Math.round(netKurus * vatRate / 100);
  return { net: netKurus / 100, vat: vatKurus / 100, gross: (netKurus + vatKurus) / 100 };
}

export function subscriptionTotals(monthlyRate: number, stores = 1) {
  const monthlyKurus = Math.round(monthlyRate * 100) * stores;
  const annualKurus = Math.round(monthlyKurus * 12 * (100 - annualDiscount) / 100);
  return { monthly: priceBreakdown(monthlyKurus), annual: priceBreakdown(annualKurus) };
}
