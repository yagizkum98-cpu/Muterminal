import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import {
  countTypes, labelReasons, listFlow, maxLabels, maxListItems, moduleStatuses, recountType,
  type CountItem, type LabelItem, type ListModule, type ListStatus, type ProductLookup, type ReferenceSource, type ShelfList, type ShelfTarget,
} from '../lib/shelf-lists';
import { query, type Document } from './database';
import {
  invalid, loadSettings, moduleById, numberValue, requireEnabled, StoreOperationError, stringValue, uuid, withSettings, type Session,
} from './store-operations';
import { traceBarcode } from './trace';

type Queryable = Pick<PoolClient, 'query'>;
type CatalogProduct = { name: string; price: number | null };
const database = { query } as unknown as Queryable;
const columns = 'id, actor, created_at AS "createdAt", status, note, items, department, shelf, count_type AS "countType", log';
const pageSize = 20;
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul', dateStyle: 'short' });

export { displayBarcode } from '../lib/shelf-lists';

export const isListModule = (id: unknown): id is ListModule => id === 'label' || id === 'shelf-count';

/** The store catalogue is the authorised product and price source; a price outside its validity dates is ignored. */
async function catalogProducts(client: Queryable, store: string, barcodes: string[]) {
  const { rows } = await client.query<{ id: string; document: Document }>(
    'SELECT id, document FROM pilot_catalog WHERE id = ANY($1::text[])', [barcodes.map(code => JSON.stringify([store, code]))]);
  const today = localDate.format(new Date());
  return new Map(rows.map(({ id, document }): [string, CatalogProduct] => {
    const { name, price, priceValidFrom, priceValidTo } = document as Record<string, string | number | null | undefined>;
    const current = typeof price === 'number' && price > 0 && (!priceValidFrom || priceValidFrom <= today) && (!priceValidTo || priceValidTo >= today);
    return [JSON.parse(id)[1], { name: String(name), price: current ? price : null }];
  }));
}

async function shelfReferences(client: Queryable, store: string, shelf: string, barcodes: string[]) {
  const { rows } = await client.query<{ barcode: string; target: number | null; verified: number | null }>(
    'SELECT barcode, target, verified FROM shelf_quantities WHERE store_id = $1 AND shelf = $2 AND barcode = ANY($3::text[])', [store, shelf, barcodes]);
  return new Map(rows.map(row => [row.barcode, {
    expected: row.target ?? row.verified, source: (row.target !== null ? 'target' : 'verified') as ReferenceSource,
  }]));
}

const barcodeValue = (value: unknown) => traceBarcode(stringValue(value, 'Barkod', 80));
// Shelf codes are compared without case or spacing differences.
const shelfValue = (value: unknown) => stringValue(value, 'Raf kodu', 40).toLocaleUpperCase('tr').replace(/\s+/g, ' ');

async function lookup(store: string, params: URLSearchParams): Promise<ProductLookup> {
  const code = stringValue(params.get('barcode'), 'Barkod', 80);
  let barcode = traceBarcode(code);
  let product = (await catalogProducts(database, store, [barcode])).get(barcode);
  if (!product) {
    const { rows } = await query<{ id: string }>(
      `SELECT id FROM pilot_catalog WHERE document->>'storeId' = $1 AND document->>'productCode' = $2 LIMIT 2`, [store, code]);
    if (rows.length === 1) {
      barcode = JSON.parse(rows[0].id)[1];
      product = (await catalogProducts(database, store, [barcode])).get(barcode);
    }
  }
  const shelf = params.get('shelf')?.trim();
  const reference = shelf ? (await shelfReferences(database, store, shelfValue(shelf), [barcode])).get(barcode) : undefined;
  return { barcode, name: product?.name ?? null, price: product?.price ?? null,
    expected: reference?.expected ?? null, source: reference?.source ?? null };
}

export async function shelfListView(store: string, session: Session, params: URLSearchParams) {
  const module = params.get('module') as ListModule;
  const settings = await loadSettings(store);
  requireEnabled(moduleById(module), settings);
  if (params.has('barcode')) return { product: await lookup(store, params) };
  const actor = session.role === 'staff' ? session.email : null;
  if (params.get('view') === 'targets') {
    if (actor) throw new StoreOperationError(403, 'Raf tanımlarını yönetici yönetir.');
    const { rows } = await query<ShelfTarget>(`SELECT shelf, barcode, name, target, verified FROM shelf_quantities
      WHERE store_id = $1 ORDER BY shelf, name, barcode LIMIT 500`, [store]);
    return { targets: rows };
  }
  const status = params.get('status');
  if (status && !moduleStatuses[module].some(option => option === status)) return invalid('Geçerli bir durum seçin.');
  const cursor = params.get('before');
  if (cursor && !uuid.test(cursor)) return invalid('Geçersiz kayıt sayfası.');
  const [{ rows }, totals] = await Promise.all([
    query<ShelfList>(`SELECT ${columns} FROM shelf_lists
      WHERE store_id = $1 AND module_id = $2 AND ($3::text IS NULL OR actor = $3) AND ($4::text IS NULL OR status = $4)
        AND ($5::uuid IS NULL OR (created_at, id) < (SELECT created_at, id FROM shelf_lists WHERE id = $5 AND store_id = $1))
      ORDER BY created_at DESC, id DESC LIMIT $6`, [store, module, actor, status, cursor, pageSize + 1]),
    query<{ status: ListStatus; lists: number; products: number }>(`
      SELECT status, count(*)::int AS lists, sum(jsonb_array_length(items))::int AS products FROM shelf_lists
      WHERE store_id = $1 AND module_id = $2 AND ($3::text IS NULL OR actor = $3) GROUP BY status`, [store, module, actor]),
  ]);
  const lists = rows.slice(0, pageSize);
  if (module === 'label') {
    const open = lists.filter(list => ['pending', 'reviewing', 'approved'].includes(list.status)) as ShelfList<LabelItem>[];
    const catalog = await catalogProducts(database, store, [...new Set(open.flatMap(list => list.items.map(item => item.barcode)))]);
    for (const list of open) list.items = list.items.map(item => withCatalog(item, catalog));
  }
  return { lists, totals: totals.rows, next: rows.length > pageSize ? lists[pageSize - 1].id : null,
    labelEnabled: settings.enabled.label };
}

function withCatalog(item: LabelItem, catalog: Map<string, CatalogProduct>): LabelItem {
  const product = catalog.get(item.barcode);
  if (!product) return item;
  return { ...item, name: product.name, ...(product.price !== null && { price: product.price, priceSource: 'catalog' as const }) };
}

function listItems(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > maxListItems ||
    !value.every(item => item && typeof item === 'object' && !Array.isArray(item))) {
    return invalid(`Listeye 1–${maxListItems} ürün ekleyin.`);
  }
  const items = value.map((item: Document): Document & { barcode: string; name: string } =>
    ({ ...item, barcode: barcodeValue(item.barcode), name: stringValue(item.name, 'Ürün adı', 150) }));
  if (new Set(items.map(item => item.barcode)).size !== items.length) return invalid('Aynı ürün listede bir kez yer alabilir.');
  return items;
}

async function insertList(client: PoolClient, id: string, store: string, module: ListModule, actor: string, payload: string,
  list: { items: (LabelItem | CountItem)[]; note: string; department?: string; shelf?: string; countType?: string }) {
  const { rowCount } = await client.query(`
    INSERT INTO shelf_lists (id, store_id, module_id, actor, items, note, department, shelf, count_type, payload)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
  [id, store, module, actor, JSON.stringify(list.items), list.note, list.department ?? null, list.shelf ?? null, list.countType ?? null, payload]);
  if (rowCount) return true;
  const { rowCount: same } = await client.query(
    'SELECT 1 FROM shelf_lists WHERE id = $1 AND store_id = $2 AND module_id = $3 AND actor = $4 AND payload = $5::jsonb',
    [id, store, module, actor, payload]);
  if (!same) throw new StoreOperationError(409, 'Bu kayıt numarası farklı bir işlemde kullanılmış.');
  return false;
}

const setStatus = `UPDATE shelf_lists SET status = $2::text, items = $3::jsonb, log = log || jsonb_build_array(
  jsonb_build_object('status', $2::text, 'actor', $4::text, 'note', $5::text, 'at', clock_timestamp())) WHERE id = $1`;

async function lockList(client: PoolClient, store: string, module: ListModule, id: unknown, actor: string | null) {
  if (typeof id !== 'string' || !uuid.test(id)) return invalid('Geçerli bir kayıt seçin.');
  const { rows: [list] } = await client.query<ShelfList>(`SELECT ${columns} FROM shelf_lists
    WHERE id = $1 AND store_id = $2 AND module_id = $3 AND ($4::text IS NULL OR actor = $4) FOR UPDATE`, [id, store, module, actor]);
  if (!list) throw new StoreOperationError(404, 'Kayıt bulunamadı.');
  return list;
}

/** Returns false when the same request was already saved (a repeated send after a lost connection). */
export async function createShelfList(store: string, session: Session, body: Document) {
  const module = moduleById(body.module);
  if (!isListModule(module.id)) return invalid('Geçerli bir modül seçin.');
  const { id, recountOf } = body;
  if (typeof id !== 'string' || !uuid.test(id)) return invalid('Geçersiz kayıt numarası.');
  const note = stringValue(body.note, 'Personel notu', 1000, true);
  const input = listItems(body.items);
  const payload = JSON.stringify({ items: body.items, note, department: body.department ?? null, shelf: body.shelf ?? null,
    countType: body.countType ?? null, recountOf: recountOf ?? null });
  const barcodes = input.map(item => item.barcode);

  return withSettings(store, async (client, settings) => {
    requireEnabled(module, settings);
    const catalog = await catalogProducts(client, store, barcodes);
    const named: typeof input = input.map(item => ({ ...item, name: catalog.get(item.barcode)?.name ?? item.name }));
    if (module.id === 'label') {
      const items = named.map((item): LabelItem => {
        const reason = labelReasons.find(option => option === item.reason) ?? invalid('Talep nedenini seçin.');
        return { barcode: item.barcode, name: item.name, quantity: numberValue(item.quantity, 'Etiket adedi', 1, maxLabels), reason };
      });
      return insertList(client, id, store, 'label', session.email, payload, { items, note });
    }
    const department = stringValue(body.department, 'Reyon', 80);
    const shelf = shelfValue(body.shelf);
    const countType = recountOf ? recountType : countTypes.find(type => type === body.countType) ?? invalid('Sayım türünü seçin.');
    const references = await shelfReferences(client, store, shelf, barcodes);
    const items = named.map((item): CountItem => {
      const typed = item.expected == null ? null : numberValue(item.expected, 'Beklenen raf adedi', 0, 1_000_000);
      const reference = references.get(item.barcode);
      return { barcode: item.barcode, name: item.name, counted: numberValue(item.counted, 'Sayılan raf adedi', 0, 1_000_000),
        expected: reference?.expected ?? typed, source: reference?.source ?? (typed === null ? null : 'manual'),
        ...(item.unlabelled === true && { unlabelled: true }) };
    });
    if (!await insertList(client, id, store, 'shelf-count', session.email, payload, { items, note, department, shelf, countType })) return false;
    if (recountOf) {
      const original = await lockList(client, store, 'shelf-count', recountOf, session.role === 'staff' ? session.email : null);
      if (original.status !== 'recount') throw new StoreOperationError(409, 'Bu yeniden sayım isteği zaten yanıtlandı.');
      await client.query(setStatus, [original.id, 'recounted', JSON.stringify(original.items), session.email, '']);
    }
    const unlabelled = items.filter(item => item.unlabelled);
    if (unlabelled.length) {
      requireEnabled(moduleById('label'), settings);
      await insertList(client, randomUUID(), store, 'label', session.email, '{}', {
        items: unlabelled.map(item => ({ barcode: item.barcode, name: item.name, quantity: 1, reason: labelReasons[0] })),
        note: `MuShelfCount · ${shelf}`,
      });
    }
    return true;
  });
}

/** The manager confirms quantities (0 skips a product). The catalogue price wins; without one the manager confirms the price. */
function confirmedLabels(list: ShelfList<LabelItem>, input: unknown, catalog: Map<string, CatalogProduct>) {
  if (!Array.isArray(input) || input.length !== list.items.length) return invalid('Etiket listesini kontrol edin.');
  const items = list.items.map((item, index): LabelItem => {
    const confirmed = input[index] as Document | null;
    if (confirmed?.barcode !== item.barcode) return invalid('Etiket listesini kontrol edin.');
    const quantity = numberValue(confirmed.quantity, 'Etiket adedi', 0, maxLabels);
    const current = withCatalog({ ...item, quantity }, catalog);
    if (!quantity || current.priceSource === 'catalog') return current;
    return { ...current, price: numberValue(confirmed.price, 'Fiyat', 1, 100_000_000), priceSource: 'manager' };
  });
  if (!items.some(item => item.quantity)) return invalid('Basılacak etiket yok. Talebi gerekçesiyle reddedin.');
  return items;
}

export async function moveShelfList(store: string, session: Session, body: Document) {
  const module = moduleById(body.module);
  const moduleId = module.id;
  if (!isListModule(moduleId)) return invalid('Geçerli bir modül seçin.');
  const status = body.status as ListStatus;
  // Staff may only confirm that their own printed labels are on the shelf; every other step is the manager's.
  if ((session.role === 'staff' || !session.canApprove) && status !== 'completed') throw new StoreOperationError(403, 'Onay yetkisi gerekir.');
  const note = stringValue(body.note, 'Karar gerekçesi', 1000, status !== 'rejected' && status !== 'recount');
  return withSettings(store, async (client, settings) => {
    requireEnabled(module, settings);
    const list = await lockList(client, store, moduleId, body.id, session.role === 'staff' ? session.email : null);
    if (!listFlow[moduleId][list.status]?.includes(status)) throw new StoreOperationError(409, 'Bu durum artık seçilemez. Kaydı yenileyin.');
    let items = list.items;
    if (moduleId === 'label' && (status === 'approved' || status === 'printed')) {
      const labels = list as ShelfList<LabelItem>;
      const catalog = await catalogProducts(client, store, labels.items.map(item => item.barcode));
      if (status === 'approved') items = confirmedLabels(labels, body.items, catalog);
      else {
        // The labels were printed from the manager's screen: refuse if the catalogue changed since it was loaded.
        const current = labels.items.map(item => withCatalog(item, catalog));
        const printed = Array.isArray(body.items) ? body.items as (Document | null)[] : [];
        if (current.some((item, index) => item.quantity && (printed[index]?.price !== item.price || printed[index]?.name !== item.name))) {
          throw new StoreOperationError(409, 'Ürün adı veya fiyat değişti. Listeyi yenileyip etiketleri yeniden yazdırın.');
        }
        items = current;
      }
    }
    if (moduleId === 'shelf-count' && status === 'approved') {
      for (const item of list.items as CountItem[]) {
        await client.query(`INSERT INTO shelf_quantities (store_id, shelf, barcode, name, verified, counted_at) VALUES ($1,$2,$3,$4,$5,$6)
          ON CONFLICT (store_id, shelf, barcode) DO UPDATE SET name = EXCLUDED.name, verified = EXCLUDED.verified, counted_at = EXCLUDED.counted_at
          WHERE shelf_quantities.counted_at IS NULL OR shelf_quantities.counted_at <= EXCLUDED.counted_at`,
        [store, list.shelf, item.barcode, item.name, item.counted, list.createdAt]);
      }
    }
    await client.query(setStatus, [list.id, status, JSON.stringify(items), session.email, note]);
  });
}

/** Sets or clears (null) the target quantity of a product on one shelf. */
export async function setShelfTarget(store: string, session: Session, body: Document) {
  if (session.role === 'staff') throw new StoreOperationError(403, 'Raf tanımlarını yönetici yönetir.');
  const shelf = shelfValue(body.shelf);
  const barcode = barcodeValue(body.barcode);
  const target = body.target === null ? null : numberValue(body.target, 'Hedef raf adedi', 0, 1_000_000);
  const typedName = stringValue(body.name, 'Ürün adı', 150);
  return withSettings(store, async (client, settings) => {
    requireEnabled(moduleById('shelf-count'), settings);
    const name = (await catalogProducts(client, store, [barcode])).get(barcode)?.name ?? typedName;
    await client.query(`INSERT INTO shelf_quantities (store_id, shelf, barcode, name, target) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (store_id, shelf, barcode) DO UPDATE SET name = EXCLUDED.name, target = EXCLUDED.target`, [store, shelf, barcode, name, target]);
    await client.query('DELETE FROM shelf_quantities WHERE store_id = $1 AND target IS NULL AND verified IS NULL', [store]);
  });
}

/** Finds an approved shelf difference that may be moved to MuDifference. */
export async function countDifference(store: string, session: Session, body: Document, client?: PoolClient) {
  if (session.role === 'staff' || !session.canApprove) throw new StoreOperationError(403, 'Onay yetkisi gerekir.');
  requireEnabled(moduleById('shelf-count'), await loadSettings(store, client));
  if (typeof body.id !== 'string' || !uuid.test(body.id)) return invalid('Geçerli bir kayıt seçin.');
  const { rows: [list] } = await (client ?? database).query<ShelfList<CountItem>>(`SELECT ${columns} FROM shelf_lists
    WHERE id = $1 AND store_id = $2 AND module_id = 'shelf-count' ${client ? 'FOR UPDATE' : ''}`, [body.id, store]);
  const index = list ? list.items.findIndex(item => item.barcode === body.barcode) : -1;
  const item = list?.items[index];
  if (!item || list.status !== 'approved' || item.expected === null || item.expected === item.counted) {
    throw new StoreOperationError(409, 'Yalnızca onaylanmış raf farkları aktarılabilir.');
  }
  if (item.differenceId) throw new StoreOperationError(409, 'Bu fark daha önce MuDifference’a aktarıldı.');
  return { list, item, index };
}

/** Runs in the transaction that creates the MuDifference record, so a difference is moved only once. */
export async function linkCountDifference(client: PoolClient, store: string, session: Session, body: Document, productId: string) {
  const { list, index } = await countDifference(store, session, body, client);
  await client.query(`UPDATE shelf_lists SET items = jsonb_set(items, ARRAY[$2::text, 'differenceId'], to_jsonb($3::text)) WHERE id = $1`,
    [list.id, String(index), productId]);
}
