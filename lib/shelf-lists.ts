/** MuLabel and MuShelfCount share one flow: staff send a barcode list, the branch manager decides on it. */
export type ListModule = 'label' | 'shelf-count';
export const labelReasons = ['Etiket yok', 'Etiket eksik', 'Etiket hasarlı', 'Etiket değişmeli'] as const;
export const recountType = 'Kontrol sayımı';
export const countTypes = ['Günlük raf sayımı', 'Reyon bazlı sayım', 'Eksik ürün sayımı', 'Fark sayımı', recountType, 'Periyodik sayım'] as const;
export const maxListItems = 50;
export const maxLabels = 100;

export const listStatuses = {
  pending: 'Bekliyor', reviewing: 'İnceleniyor', approved: 'Onaylandı', printed: 'Yazdırıldı', completed: 'Tamamlandı',
  rejected: 'Reddedildi', recount: 'Yeniden sayım istendi', recounted: 'Yeniden sayıldı',
} as const;
export type ListStatus = keyof typeof listStatuses;

export const listFlow: Record<ListModule, Partial<Record<ListStatus, ListStatus[]>>> = {
  label: { pending: ['reviewing', 'rejected'], reviewing: ['approved', 'rejected'], approved: ['printed'], printed: ['completed'] },
  'shelf-count': { pending: ['approved', 'recount'] },
};
export const moduleStatuses: Record<ListModule, ListStatus[]> = {
  label: ['pending', 'reviewing', 'approved', 'printed', 'completed', 'rejected'],
  'shelf-count': ['pending', 'approved', 'recount', 'recounted'],
};

/** Prices are in kuruş. `priceSource` tells whether the store catalogue or the manager confirmed the price. */
export type LabelItem = {
  barcode: string; name: string; quantity: number; reason: string;
  price?: number | null; priceSource?: 'catalog' | 'manager' | null;
};
/** `expected` is a shelf quantity (target, last verified count or typed by staff), never the total store stock. */
export type ReferenceSource = 'target' | 'verified' | 'manual';
export type CountItem = {
  barcode: string; name: string; counted: number; expected: number | null; source: ReferenceSource | null;
  unlabelled?: boolean; differenceId?: string;
};
export type ShelfList<Item = LabelItem | CountItem> = {
  id: string; actor: string; createdAt: string; status: ListStatus; note: string; items: Item[];
  department: string | null; shelf: string | null; countType: string | null;
  log: { status: ListStatus; actor: string; note: string; at: string }[];
};
export type ShelfTarget = { shelf: string; barcode: string; name: string; target: number | null; verified: number | null };
export type ProductLookup = {
  barcode: string; name: string | null; price: number | null; expected: number | null; source: ReferenceSource | null;
};

/** The barcode as printed on the product: stored GTINs are padded to 14 digits. */
export function displayBarcode(code: string) {
  if (!/^0\d{13}$/.test(code)) return code;
  return /^0{6}/.test(code) ? code.slice(6) : code.slice(1);
}

/** EAN-13 / EAN-8 bar pattern, 1 for a bar and 0 for a space; null when the code is not a valid EAN or UPC-A. */
export function eanBars(barcode: string) {
  const code = displayBarcode(barcode);
  if (!/^(?:\d{8}|\d{13})$/.test(code)) return null;
  const digits = Array.from(code, Number);
  const sum = digits.slice(0, -1).reverse().reduce((total, digit, index) => total + digit * (index % 2 ? 1 : 3), 0);
  if ((10 - sum % 10) % 10 !== digits.at(-1)) return null;
  const left = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const right = left.map(bits => Array.from(bits, bit => bit === '1' ? '0' : '1').join(''));
  const even = right.map(bits => Array.from(bits).reverse().join(''));
  const parity = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const body = code.length === 13 ? digits.slice(1) : digits;
  const pattern = code.length === 13 ? parity[digits[0]] : 'LLLL';
  const half = pattern.length;
  return ['101', ...body.slice(0, half).map((digit, index) => (pattern[index] === 'L' ? left : even)[digit]),
    '01010', ...body.slice(half).map(digit => right[digit]), '101'].join('');
}
