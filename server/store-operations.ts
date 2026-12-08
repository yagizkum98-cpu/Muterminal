import type { PoolClient } from 'pg';
import {
  nextOperationStates, observeOperation, storeModules, temperature, temperatureAreas,
  type OperationSettings, type OperationValue, type StoreOperationRecord,
} from '../lib/store-operations';
import { ensureSchema, query, transaction, type Document } from './database';
import type { PanelRole } from './panels';
import { storeSubscription } from './subscriptions';

export type Session = { role: PanelRole; email: string; canApprove: boolean };
type Module = (typeof storeModules)[number];
export const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const recordColumns = 'id, fields AS values, checklist, note, observation, actor, created_at AS "createdAt", status, review, progress_log AS "progressLog"';
const pageSize = 20;

export class StoreOperationError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function invalid(message: string): never {
  throw new StoreOperationError(400, message);
}

export function moduleById(id: unknown) {
  const module = storeModules.find(item => item.id === id);
  if (!module) throw new StoreOperationError(404, 'Mağaza modülü bulunamadı.');
  return module;
}

export async function loadSettings(store: string, client?: PoolClient): Promise<OperationSettings> {
  const sql = 'SELECT document FROM store_operation_settings WHERE store_id = $1';
  const result = client ? await client.query<{ document: Partial<OperationSettings> }>(sql, [store])
    : await query<{ document: Partial<OperationSettings> }>(sql, [store]);
  const settings = result.rows[0]?.document;
  return {
    enabled: Object.fromEntries(storeModules.map(module => [module.id,
      settings?.enabled?.[module.id] ?? module.enabledByDefault ?? false])),
    ranges: settings?.ranges ?? {},
    queueLimit: settings?.queueLimit ?? null,
  };
}

export async function withSettings<T>(store: string, work: (client: PoolClient, settings: OperationSettings) => Promise<T>) {
  await ensureSchema();
  return transaction(async client => {
    await client.query("INSERT INTO store_operation_settings (store_id) VALUES ($1) ON CONFLICT DO NOTHING", [store]);
    await client.query('SELECT store_id FROM store_operation_settings WHERE store_id = $1 FOR UPDATE', [store]);
    return work(client, await loadSettings(store, client));
  });
}

export function requireEnabled(module: Module, settings: OperationSettings) {
  if (!settings.enabled[module.id]) throw new StoreOperationError(404, 'Bu modül seçilen mağazada kapalı.');
}

export function stringValue(value: unknown, label: string, limit: number, optional = false) {
  if (value == null && optional) return '';
  if (typeof value !== 'string' || (!optional && !value.trim()) || value.trim().length > limit ||
    /[\u0000\uD800-\uDFFF]/u.test(value)) {
    return invalid(`${label} alanını kontrol edin.`);
  }
  return value.trim();
}

export function numberValue(value: unknown, label: string, min: number, max: number, decimals = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max ||
    (decimals ? Math.round(value * 100) / 100 !== value : !Number.isInteger(value))) {
    return invalid(`${label} alanını kontrol edin.`);
  }
  return value;
}

function fieldValues(module: Module, input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid('Kayıt alanlarını kontrol edin.');
  const fields = input as Document;
  const values: Record<string, OperationValue> = {};
  for (const field of module.fields) {
    const value = fields[field.key];
    if (field.kind === 'select') {
      if (typeof value !== 'string' || !field.options?.includes(value)) return invalid(`${field.label} alanını kontrol edin.`);
      values[field.key] = value;
    } else if (field.kind === 'number') {
      values[field.key] = numberValue(value, field.label, field.min!, field.max!, field.decimals);
    } else if (field.kind === 'datetime') {
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
        !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) return invalid('Kontrol zamanı geçersiz.');
      values[field.key] = value;
    } else {
      values[field.key] = stringValue(value, field.label, 240, field.optional);
    }
  }
  return values;
}

export async function storeOperationView(store: string, session: Session, params: URLSearchParams) {
  const settings = await loadSettings(store);
  const id = params.get('module');
  if (!id) return { settings };
  const module = moduleById(id);
  requireEnabled(module, settings);
  const actor = session.role === 'staff' ? session.email : null;
  if (module.report) {
    const { rows } = await query<StoreOperationRecord>(`
      SELECT DISTINCT ON (fields->>'area') ${recordColumns}
      FROM store_operation_records
      WHERE store_id = $1 AND module_id = 'temperature' AND ($2::text IS NULL OR actor = $2)
      ORDER BY fields->>'area', created_at DESC, id DESC`, [store, actor]);
    return { settings, records: rows, next: null };
  }
  const cursor = params.get('before');
  if (cursor && !uuid.test(cursor)) return invalid('Geçersiz kayıt sayfası.');
  const { rows } = await query<StoreOperationRecord>(`
    SELECT ${recordColumns} FROM store_operation_records
    WHERE store_id = $1 AND module_id = $2 AND ($3::text IS NULL OR actor = $3)
      AND (NOT $4::boolean OR status = 'pending')
      AND ($5::uuid IS NULL OR (created_at, id) < (
        SELECT created_at, id FROM store_operation_records
        WHERE id = $5 AND store_id = $1 AND module_id = $2 AND ($3::text IS NULL OR actor = $3)
      ))
    ORDER BY created_at DESC, id DESC LIMIT $6`,
  [store, module.id, actor, params.get('status') === 'pending', cursor, pageSize + 1]);
  return { settings, records: rows.slice(0, pageSize), next: rows.length > pageSize ? rows[pageSize - 1].id : null };
}

export async function saveStoreOperation(store: string, session: Session, body: Document) {
  const module = moduleById(body.module);
  if (module.report || module.list) return invalid('Bu modülde kontrol kaydı oluşturulamaz.');
  if (typeof body.id !== 'string' || !uuid.test(body.id)) return invalid('Geçersiz kayıt numarası.');
  const values = fieldValues(module, body.values);
  const note = stringValue(body.note, 'Personel notu', 1000, true);
  if (!Array.isArray(body.checklist) || body.checklist.length !== module.checklist.length ||
    !body.checklist.every(checked => checked === true)) return invalid('Kontrol listesini tamamlayın.');

  return withSettings(store, async (client, settings) => {
    requireEnabled(module, settings);
    const observation = observeOperation(module.id, values, settings);
    const params = [body.id, store, module.id, session.email, JSON.stringify(values), note];
    const { rowCount } = await client.query(`
      INSERT INTO store_operation_records (id, store_id, module_id, actor, fields, note, checklist, observation)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
    [...params, JSON.stringify(module.checklist), observation ? JSON.stringify(observation) : null]);
    if (rowCount) return true;
    const existing = await client.query(`
      SELECT 1 FROM store_operation_records WHERE id = $1 AND store_id = $2 AND module_id = $3
        AND actor = $4 AND fields = $5::jsonb AND note = $6`, params);
    if (!existing.rowCount) throw new StoreOperationError(409, 'Bu kayıt numarası farklı bir işlemde kullanılmış.');
    return false;
  });
}

export async function reviewStoreOperation(store: string, session: Session, body: Document) {
  if (!session.canApprove || session.role === 'staff') throw new StoreOperationError(403, 'Onay yetkisi gerekir.');
  const module = moduleById(body.module);
  const { id, status } = body;
  if (typeof id !== 'string' || !uuid.test(id) || (status !== 'approved' && status !== 'rejected')) {
    return invalid('Geçerli bir kayıt ve karar seçin.');
  }
  const note = stringValue(body.note, 'Karar gerekçesi', 1000);
  return withSettings(store, async (client, settings) => {
    requireEnabled(module, settings);
    const { rowCount } = await client.query(`
      UPDATE store_operation_records SET status = $4,
        review = jsonb_build_object('actor', $5::text, 'note', $6::text, 'at', clock_timestamp())
      WHERE id = $1 AND store_id = $2 AND module_id = $3 AND status = 'pending'`,
    [id, store, module.id, status, session.email, note]);
    if (!rowCount) throw new StoreOperationError(409, 'Bekleyen kayıt bulunamadı veya karar zaten verildi.');
  });
}

export async function configureStoreOperations(store: string, session: Session, body: Document) {
  if (session.role === 'staff') throw new StoreOperationError(403, 'Mağaza ayarlarını değiştirme yetkisi gerekir.');
  const subscription = session.role === 'admin' && body.action === 'module' && body.enabled === true
    ? await storeSubscription(store) : undefined;
  return withSettings(store, async (client, settings) => {
    if (body.action === 'module') {
      if (session.role !== 'admin') throw new StoreOperationError(403, 'Modül erişimini admin yönetir.');
      const module = moduleById(body.module);
      if (typeof body.enabled !== 'boolean') return invalid('Modül durumunu seçin.');
      if (subscription && !subscription.modules.includes(module.id)) {
        throw new StoreOperationError(403, 'Bu ek modül mağazanın aboneliğinde yer almıyor.');
      }
      settings.enabled[module.id] = body.enabled;
    } else if (body.action === 'range') {
      const area = temperatureAreas.find(item => item === body.area);
      if (!area) return invalid('Geçerli bir kontrol alanı seçin.');
      if (body.range === null) delete settings.ranges[area];
      else {
        const min = numberValue(body.min, 'Alt sınır', temperature.min!, temperature.max!, true);
        const max = numberValue(body.max, 'Üst sınır', temperature.min!, temperature.max!, true);
        if (min > max) return invalid('Alt sınır üst sınırdan büyük olamaz.');
        settings.ranges[area] = { min, max };
      }
    } else if (body.action === 'queue') {
      settings.queueLimit = body.limit === null ? null : numberValue(body.limit, 'Kuyruk eşiği', 1, 1000);
    } else return invalid('Geçerli bir ayar seçin.');
    await client.query('UPDATE store_operation_settings SET document = $2 WHERE store_id = $1',
      [store, JSON.stringify(settings)]);
    return settings;
  });
}

export async function advanceStoreOperation(store: string, session: Session, body: Document) {
  const module = moduleById(body.module);
  const { id, state } = body;
  if (typeof id !== 'string' || !uuid.test(id) || !module.fields.some(field => field.key === 'progress')) {
    return invalid('Geçerli bir takip kaydı seçin.');
  }
  const note = stringValue(body.note, 'Durum notu', 1000);
  return withSettings(store, async (client, settings) => {
    requireEnabled(module, settings);
    const actor = session.role === 'staff' ? session.email : null;
    const { rows: [record] } = await client.query<StoreOperationRecord>(`
      SELECT ${recordColumns} FROM store_operation_records
      WHERE id = $1 AND store_id = $2 AND module_id = $3 AND ($4::text IS NULL OR actor = $4)`,
    [id, store, module.id, actor]);
    if (!record) throw new StoreOperationError(404, 'Takip kaydı bulunamadı.');
    if (!nextOperationStates(record).some(option => state === option)) {
      throw new StoreOperationError(409, 'Bu durum artık seçilemez. Kaydı yenileyin.');
    }
    await client.query(`
      UPDATE store_operation_records SET progress_log = progress_log ||
        jsonb_build_array(jsonb_build_object('state', $2::text, 'actor', $3::text, 'note', $4::text, 'at', clock_timestamp()))
      WHERE id = $1`, [id, state, session.email, note]);
  });
}
