export type OperationValue = string | number;

type Field = {
  key: string;
  label: string;
  kind: 'text' | 'number' | 'select' | 'datetime';
  options?: readonly string[];
  min?: number;
  max?: number;
  decimals?: boolean;
  optional?: boolean;
};

type StoreModule = {
  id: string;
  name: string;
  description: string;
  fields: Field[];
  checklist: string[];
  enabledByDefault?: boolean;
  report?: boolean;
  /** Works with barcode lists (lib/shelf-lists.ts) instead of single control records. */
  list?: boolean;
};

const text = (key: string, label: string, optional = false): Field => ({ key, label, kind: 'text', optional });
const number = (key: string, label: string, min = 0, max = 1_000_000, decimals = false): Field =>
  ({ key, label, kind: 'number', min, max, decimals });
const choice = (key: string, label: string, options: readonly string[]): Field => ({ key, label, kind: 'select', options });

export const temperatureAreas = ['Soğuk Oda', 'Dondurucu', 'Kuru Depo'] as const;
export const temperature = number('temperature', 'Ölçülen sıcaklık (°C)', -100, 100, true);
const queueLength = number('queueLength', 'Kuyruktaki kişi sayısı', 0, 1000);
const register = text('register', 'Kasa numarası');
const barcode = text('barcode', 'Barkod');
const area = text('area', 'Alan / raf');
const quantity = number('quantity', 'Miktar');
export const operationProgress = ['Açık', 'İşlemde', 'Tamamlandı'] as const;
export type OperationProgress = (typeof operationProgress)[number];

export const storeModules: StoreModule[] = [
  {
    id: 'temperature', name: 'MuTemp Lite', description: 'Mağaza alanlarının sıcaklık ölçümleri', enabledByDefault: true,
    fields: [choice('area', 'Kontrol alanı', temperatureAreas), temperature],
    checklist: ['Ölçümü seçilen alanda yaptım.', 'Cihaz göstergesini kontrol ettim.'],
  },
  {
    id: 'cashier', name: 'MuCashier Lite', description: 'Kasa durumu, kuyruk ve görev talebi', enabledByDefault: true,
    fields: [register, choice('registerStatus', 'Kasa durumu', ['Açık', 'Kapalı', 'Arızalı']), queueLength,
      text('task', 'Görev talebi', true)],
    checklist: ['Kasa durumunu yerinde doğruladım.', 'Kuyruğu saydım.'],
  },
  {
    id: 'warehouse', name: 'MuWarehouse Lite', description: 'Mağaza deposundaki ürünlerin konumu ve miktarı', enabledByDefault: true,
    fields: [barcode, text('location', 'Depo alanı / raf'), quantity,
      choice('condition', 'Kontrol durumu', ['Uygun', 'Uygunsuzluk var'])],
    checklist: ['Barkodu ve konumu kontrol ettim.', 'Ürünleri fiziksel olarak saydım.'],
  },
  {
    id: 'price', name: 'MuPrice Lite', description: 'Etiket ve kasa fiyatı karşılaştırması', enabledByDefault: true,
    fields: [barcode, number('labelPrice', 'Etiket fiyatı (₺)', 0, 1_000_000, true),
      number('registerPrice', 'Kasa fiyatı (₺)', 0, 1_000_000, true)],
    checklist: ['Etiketin ürüne ait olduğunu doğruladım.', 'Kasa fiyatını kontrol ettim.'],
  },
  { id: 'heat-map', name: 'MuHeatMap', description: 'Alan bazında son sıcaklık ölçümleri ve eşik durumu', fields: [], checklist: [], report: true },
  {
    id: 'cold-chain', name: 'MuColdChain', description: 'Ürün sıcaklığı ve soğuk zincir değerlendirmesi',
    fields: [barcode, text('product', 'Ürün adı'), temperature, { key: 'checkedAt', label: 'Kontrol zamanı', kind: 'datetime' },
      choice('condition', 'Kontrol sonucu', ['Uygun', 'Uygunsuzluk var']), text('request', 'Karar talebi')],
    checklist: ['Ürünü ve ölçüm zamanını doğruladım.'],
  },
  {
    id: 'queue', name: 'MuQueue', description: 'Kasa kuyruğu sayımları ve yoğunluk uyarıları',
    fields: [register, queueLength], checklist: ['Kuyruğu yerinde saydım.'],
  },
  {
    id: 'pos-check', name: 'MuPOS Check', description: 'Kasa cihazı ve işlem sorunlarının kaydı',
    fields: [register, choice('issue', 'Sorun türü', ['Barkod okunmuyor', 'Fiyat uyuşmazlığı', 'Cihaz arızası', 'Diğer']),
      text('description', 'Açıklama'), choice('progress', 'Çözüm durumu', operationProgress)],
    checklist: ['Sorunu gözlemledim veya doğruladım.'],
  },
  {
    id: 'shelf', name: 'MuShelf', description: 'Eksik ürün ve raf durumu',
    fields: [area, barcode, number('missing', 'Eksik miktar'), choice('condition', 'Raf durumu', ['Düzenli', 'İşlem gerekiyor'])],
    checklist: ['Rafı ve ürün etiketini kontrol ettim.'],
  },
  {
    id: 'waste', name: 'MuWaste', description: 'Fire nedeni ve miktarı',
    fields: [barcode, quantity, text('reason', 'Fire nedeni')], checklist: ['Fire miktarını doğruladım.'],
  },
  {
    id: 'cleaning', name: 'MuCleaning', description: 'Günlük temizlik kontrol listesi',
    fields: [area, choice('condition', 'Temizlik durumu', ['Tamamlandı', 'İşlem gerekiyor'])],
    checklist: ['Zemin durumunu kontrol ettim.', 'Yüzeyleri kontrol ettim.', 'Atık alanını kontrol ettim.'],
  },
  {
    id: 'equipment', name: 'MuEquipment', description: 'Ekipman arızası ve bakım talebi',
    fields: [text('equipment', 'Ekipman'), choice('issue', 'Talep türü', ['Arıza', 'Bakım']), text('description', 'Açıklama')],
    checklist: ['Ekipmanı ve konumunu doğruladım.'],
  },
  {
    id: 'receiving', name: 'MuReceiving', description: 'Gelen ürün ve miktar doğrulaması',
    fields: [barcode, text('delivery', 'Teslimat / irsaliye referansı'), number('expected', 'Beklenen miktar'), quantity],
    checklist: ['Teslimat belgesini kontrol ettim.', 'Gelen ürünü saydım.'],
  },
  {
    id: 'task', name: 'MuTask', description: 'Personel görevi ve tamamlanma bildirimi',
    fields: [text('task', 'Görev'), text('assignee', 'Sorumlu personel'), choice('progress', 'Görev durumu', operationProgress)],
    checklist: ['Görevi ve sorumlu personeli doğruladım.'],
  },
  {
    id: 'safety', name: 'MuSafety', description: 'İş güvenliği riski ve takip kaydı',
    fields: [area, text('risk', 'Risk açıklaması'), choice('progress', 'Takip durumu', operationProgress)],
    checklist: ['Riskin yerini ve durumunu doğruladım.'],
  },
  {
    id: 'energy', name: 'MuEnergy', description: 'Enerji sayacı okumaları',
    fields: [text('meter', 'Sayaç kodu'), number('reading', 'Sayaç değeri (kWh)', 0, 1_000_000_000, true)],
    checklist: ['Doğru sayacı ve birimi kontrol ettim.'],
  },
  {
    id: 'shift', name: 'MuShift', description: 'Açık iş ve sorunların vardiya devri',
    fields: [text('shift', 'Vardiya'), text('handover', 'Devralan personel'), text('openItems', 'Açık işler ve sorunlar')],
    checklist: ['Açık işleri ve devralan personeli doğruladım.'],
  },
  { id: 'label', name: 'MuLabel Lite', description: 'Etiket talebi, yönetici onayı ve etiket baskısı', fields: [], checklist: [], list: true },
  { id: 'shelf-count', name: 'MuShelfCount Lite', description: 'Barkodla raf sayımı, fark listesi ve yönetici onayı', fields: [], checklist: [], list: true },
];

export type ReferenceRange = { min: number; max: number };
export type OperationSettings = {
  enabled: Record<string, boolean>;
  ranges: Partial<Record<(typeof temperatureAreas)[number], ReferenceRange>>;
  queueLimit: number | null;
};

export type Observation = {
  state: 'normal' | 'alert' | 'unset';
  label: string;
  reference?: string;
};

export function observeOperation(
  moduleId: string, values: Record<string, OperationValue>, settings: OperationSettings,
): Observation | null {
  if (moduleId === 'temperature') {
    const range = settings.ranges[values.area as keyof OperationSettings['ranges']];
    if (!range) return { state: 'unset', label: 'Bu alan için sıcaklık aralığı tanımlanmadı.' };
    const measured = Number(values.temperature);
    const reference = `${range.min} °C – ${range.max} °C`;
    if (measured < range.min) return { state: 'alert', label: 'Alt sınırın altında', reference };
    if (measured > range.max) return { state: 'alert', label: 'Üst sınırın üzerinde', reference };
    return { state: 'normal', label: 'Tanımlı aralık içinde', reference };
  }
  if (moduleId === 'cashier' || moduleId === 'queue') {
    if (settings.queueLimit === null) return { state: 'unset', label: 'Kuyruk eşiği tanımlanmadı.' };
    const alert = Number(values.queueLength) >= settings.queueLimit;
    return { state: alert ? 'alert' : 'normal', label: alert ? 'Yoğunluk uyarısı' : 'Yoğunluk eşiğinin altında',
      reference: `${settings.queueLimit} kişi` };
  }
  if (moduleId === 'price') {
    const difference = Math.round(Number(values.registerPrice) * 100) - Math.round(Number(values.labelPrice) * 100);
    return { state: difference ? 'alert' : 'normal', label: difference ? 'Fiyat farkı var' : 'Fiyatlar eşleşiyor',
      reference: `${(difference / 100).toFixed(2)} ₺` };
  }
  if (moduleId === 'receiving') {
    const match = values.quantity === values.expected;
    return { state: match ? 'normal' : 'alert', label: match ? 'Miktar eşleşiyor' : 'Miktar farkı var' };
  }
  return null;
}

export type StoreOperationRecord = {
  id: string;
  values: Record<string, OperationValue>;
  checklist: string[];
  note: string;
  observation: Observation | null;
  actor: string;
  createdAt: string;
  status: 'pending' | 'approved' | 'rejected';
  review: { actor: string; note: string; at: string } | null;
  progressLog: { state: OperationProgress; actor: string; note: string; at: string }[];
};

export function nextOperationStates(record: Pick<StoreOperationRecord, 'values' | 'status' | 'progressLog'>) {
  if (record.status === 'rejected') return [];
  const current = record.progressLog.at(-1)?.state ?? record.values.progress;
  const index = operationProgress.findIndex(state => state === current);
  return index < 0 ? [] : operationProgress.slice(index + 1);
}
