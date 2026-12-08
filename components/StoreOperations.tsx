import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  nextOperationStates, observeOperation, storeModules, temperatureAreas,
  type Observation, type OperationSettings, type OperationValue, type StoreOperationRecord,
} from '../lib/store-operations';
import type { ListModule } from '../lib/shelf-lists';
import type { PanelRole } from '../server/panels';
import { useLanguage, useTranslate } from './LanguagePicker';
import ShelfLists from './ShelfLists';
import styles from './StoreOperations.module.css';

type StoreLocation = { id: string; name: string };
type Context = { storeId: string; stores: StoreLocation[]; canApprove: boolean };
type View = { settings: OperationSettings; records?: StoreOperationRecord[]; next?: string | null };
type Module = (typeof storeModules)[number];
type RequestOptions = { body?: Record<string, unknown>; signal?: AbortSignal };
type Request = <T>(path: string, options?: RequestOptions) => Promise<T>;
const endpoint = '/api/store-operations';
const statuses = { pending: 'Onay bekliyor', approved: 'Onaylandı', rejected: 'Reddedildi' };

function newRequestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function loadError(error: unknown) {
  return error instanceof Error ? error.message : 'İşlem tamamlanamadı.';
}

function useChoiceLabel() {
  const t = useTranslate();
  const language = useLanguage();
  const english: Record<string, string> = { Açık: 'Open', Kapalı: 'Closed' };
  return (value: string) => language === 'en' && Object.hasOwn(english, value) ? english[value] : t(value);
}

export default function StoreOperations({ role, mobile, showLocked = false }: { role: PanelRole; mobile: boolean; showLocked?: boolean }) {
  const t = useTranslate();
  const [context, setContext] = useState<Context>();
  const [store, setStore] = useState('');
  const [error, setError] = useState('');
  const request: Request = useCallback(async <T,>(path: string, options?: RequestOptions) => {
    const response = await fetch(path, {
      headers: { 'x-muterminal-panel': role, 'x-muterminal-mobile': mobile ? '1' : '0',
        ...(options?.body && { 'Content-Type': 'application/json' }) },
      method: options?.body ? 'POST' : 'GET',
      body: options?.body ? JSON.stringify(options.body) : undefined,
      signal: options?.signal,
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new Error(result?.error ?? 'İşlem tamamlanamadı.');
    }
    return response.json() as Promise<T>;
  }, [role, mobile]);

  useEffect(() => {
    const controller = new AbortController();
    request<Context>('/api/context', { signal: controller.signal }).then(data => {
      setContext(data);
      setStore(data.stores.find(location => location.id === data.storeId)?.id ?? data.stores[0]?.id ?? '');
    }).catch(error => { if (!controller.signal.aborted) setError(loadError(error)); });
    return () => controller.abort();
  }, [request]);

  return <main className={styles.main}>
    <header className={styles.heading}>
      <h2>{t('Mağaza operasyonları')}</h2>
      {context && <label>{t('Mağaza')}
        <select value={store} onChange={event => setStore(event.target.value)} disabled={context.stores.length <= 1}>
          {context.stores.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}
        </select>
      </label>}
    </header>
    {error && <p role="alert">{t(error)}</p>}
    {!context && !error && <p role="status">{t('Yükleniyor…')}</p>}
    {context && store && <StoreWorkspace key={store} {...{ store, role, request, showLocked }} canApprove={context.canApprove} />}
  </main>;
}

function StoreWorkspace({ store, role, request, canApprove, showLocked }: {
  store: string; role: PanelRole; request: Request; canApprove: boolean; showLocked: boolean;
}) {
  const t = useTranslate();
  const [settings, setSettings] = useState<OperationSettings>();
  const [selection, setSelection] = useState('');
  const [error, setError] = useState('');
  const path = `${endpoint}?store=${encodeURIComponent(store)}`;
  useEffect(() => {
    const controller = new AbortController();
    request<View>(path, { signal: controller.signal }).then(result => setSettings(result.settings))
      .catch(error => { if (!controller.signal.aborted) setError(loadError(error)); });
    return () => controller.abort();
  }, [path, request]);

  if (!settings) return error ? <p role="alert">{t(error)}</p> : <p role="status">{t('Yükleniyor…')}</p>;
  const enabled = storeModules.filter(module => settings.enabled[module.id]);
  const current = selection === 'settings' ? null : enabled.find(module => module.id === selection) ?? enabled[0];
  return <div className={styles.layout}>
    <nav className={`workspace-sidebar ${styles.navigation}`} aria-label={t('Ek modüller')}>
      <h2>{t('Ek modüller')}</h2>
      {enabled.map(module => <button key={module.id} type="button" onClick={() => setSelection(module.id)}
        aria-pressed={current?.id === module.id}>{module.name}</button>)}
      {role !== 'staff' && <button type="button" onClick={() => setSelection('settings')}
        aria-pressed={selection === 'settings'}>{t('Mağaza ayarları')}</button>}
      {showLocked && storeModules.filter(module => !settings.enabled[module.id]).map(module =>
        <button key={module.id} type="button" className="locked-tab" data-locked-feature={module.name} data-locked-plan=""
          aria-haspopup="dialog">{module.name}<span className="lock-badge">{t('Ek modül')}</span></button>)}
    </nav>
    {selection === 'settings' && role !== 'staff' ? <SettingsEditor
      {...{ role, request, path, settings, setSettings }} />
      : current?.list ? <ShelfLists key={current.id} module={current.id as ListModule} newId={newRequestId}
        {...{ request, path, role }} canApprove={canApprove || role === 'manager'} />
      : current ? <ModuleWorkspace key={current.id} module={current} {...{ settings, canApprove, request, path, role }} />
        : <section className={styles.surface}><p>{t('Bu mağazada etkin ek modül yok.')}</p></section>}
  </div>;
}

function SettingsEditor({ settings, role, request, path, setSettings }: {
  settings: OperationSettings; role: PanelRole; request: Request; path: string; setSettings: (value: OperationSettings) => void;
}) {
  const t = useTranslate();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function save(body: Record<string, unknown>) {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const result = await request<View>(path, { body });
      setSettings(result.settings);
      setMessage('Mağaza ayarları kaydedildi.');
    } catch (error) { setError(loadError(error)); }
    finally { setBusy(false); }
  }
  return <section className={styles.surface}>
    <h2>{t('Mağaza ayarları')}</h2>
    <p role="status">{t(message)}</p>
    {error && <p role="alert">{t(error)}</p>}
    {role === 'admin' && <fieldset disabled={busy}>
      <legend>{t('Modül erişimi')}</legend>
      <div className={styles.switches}>{storeModules.map(module => <label key={module.id}>
        <input type="checkbox" checked={settings.enabled[module.id]}
          onChange={event => void save({ action: 'module', module: module.id, enabled: event.target.checked })} />
        {module.name}
      </label>)}</div>
    </fieldset>}
    <h3>{t('Sıcaklık aralıkları')}</h3>
    <p>{t('Aralıkları mağazanızın onaylı prosedürlerine göre tanımlayın.')}</p>
    {temperatureAreas.map(area => {
      const range = settings.ranges[area];
      return <form key={`${area}:${range?.min}:${range?.max}`} onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void save({ action: 'range', area, min: Number(form.get('min')), max: Number(form.get('max')) });
      }}>
        <fieldset disabled={busy} className={styles.inlineFields}>
          <legend>{t(area)}</legend>
          <label>{t('Alt sınır (°C)')}<input name="min" type="number" step="0.01" min="-100" max="100" required defaultValue={range?.min} /></label>
          <label>{t('Üst sınır (°C)')}<input name="max" type="number" step="0.01" min="-100" max="100" required defaultValue={range?.max} /></label>
          <button>{t('Kaydet')}</button>
          {range && <button className="secondary" type="button" onClick={() => void save({ action: 'range', area, range: null })}>
            {t('Aralığı kaldır')}
          </button>}
        </fieldset>
      </form>;
    })}
    <form key={settings.queueLimit ?? 'unset'} onSubmit={event => {
      event.preventDefault();
      const limit = Number(new FormData(event.currentTarget).get('limit'));
      void save({ action: 'queue', limit });
    }}>
      <fieldset disabled={busy} className={styles.inlineFields}>
        <legend>{t('Kuyruk uyarısı')}</legend>
        <label>{t('Uyarıyı başlatan kişi sayısı')}
          <input name="limit" type="number" min="1" max="1000" required defaultValue={settings.queueLimit ?? undefined} />
        </label>
        <button>{t('Kaydet')}</button>
        {settings.queueLimit !== null && <button className="secondary" type="button"
          onClick={() => void save({ action: 'queue', limit: null })}>{t('Eşiği kaldır')}</button>}
      </fieldset>
    </form>
  </section>;
}

function ObservationLabel({ observation }: { observation: Observation | null }) {
  const t = useTranslate();
  if (!observation) return null;
  return <span className={styles.observation} data-state={observation.state}>
    {t(observation.label)}{observation.reference && ` · ${t(observation.reference)}`}
  </span>;
}

function CreateRecord({ module, request, path, settings, refresh }: {
  module: Module; request: Request; path: string; settings: OperationSettings; refresh: () => void;
}) {
  const t = useTranslate();
  const choiceLabel = useChoiceLabel();
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const attempt = useRef<{ payload: string; id: string } | null>(null);
  const values: Record<string, OperationValue> = {};
  for (const field of module.fields) {
    const raw = inputs[field.key] ?? '';
    if (field.kind === 'number') {
      if (raw !== '') values[field.key] = Number(raw);
    } else if (field.kind === 'datetime') {
      const date = new Date(raw);
      if (Number.isFinite(date.getTime())) values[field.key] = date.toISOString();
    } else values[field.key] = raw;
  }
  const observation = module.fields.every(field => field.optional || (field.key in values && values[field.key] !== ''))
    ? observeOperation(module.id, values, settings) : null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const body = { action: 'create', module: module.id, values, note: data.get('note'),
      checklist: module.checklist.map((_, index) => data.has(`check-${index}`)) };
    const payload = JSON.stringify(body);
    if (attempt.current?.payload !== payload) attempt.current = { payload, id: newRequestId() };
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await request(path, { body: { ...body, id: attempt.current.id } });
      attempt.current = null;
      setInputs({});
      form.reset();
      setMessage('Kayıt incelemeye gönderildi.');
      refresh();
    } catch (error) { setError(loadError(error)); }
    finally { setBusy(false); }
  }

  return <form onSubmit={submit}>
    <fieldset className={styles.create} disabled={busy}>
      <legend>{t('Yeni kontrol kaydı')}</legend>
      <div className={styles.inputs}>{module.fields.map(field => <label key={field.key}>
        {t(field.label)}
        {field.kind === 'select'
          ? <select required value={inputs[field.key] ?? ''} onChange={event => setInputs({ ...inputs, [field.key]: event.target.value })}>
            <option value="">{t('Seçin')}</option>
            {field.options?.map(option => <option key={option} value={option}>{choiceLabel(option)}</option>)}
          </select>
          : <input type={field.kind === 'datetime' ? 'datetime-local' : field.kind} value={inputs[field.key] ?? ''}
            onChange={event => setInputs({ ...inputs, [field.key]: event.target.value })}
            min={field.min} max={field.max} step={field.kind === 'number' ? field.decimals ? '0.01' : '1' : undefined}
            maxLength={field.kind === 'text' ? 240 : undefined} required={!field.optional} />}
      </label>)}</div>
      {observation && <div aria-live="polite"><ObservationLabel observation={observation} /></div>}
      <fieldset className={styles.checklist}>
        <legend>{t('Kontrol listesi')}</legend>
        {module.checklist.map((item, index) => <label key={item}>
          <input type="checkbox" name={`check-${index}`} required />{t(item)}
        </label>)}
      </fieldset>
      <label>{t('Personel notu')}<textarea name="note" maxLength={1000} rows={2} /></label>
      <button>{t('İncelemeye gönder')}</button>
    </fieldset>
    {error && <p role="alert">{t(error)}</p>}
    {message && <p role="status">{t(message)}</p>}
  </form>;
}

function ModuleWorkspace({ module, settings, canApprove, request, path, role }: {
  module: Module; settings: OperationSettings; canApprove: boolean; request: Request; path: string; role: PanelRole;
}) {
  const t = useTranslate();
  const language = useLanguage();
  const choiceLabel = useChoiceLabel();
  const [view, setView] = useState<View>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [pages, setPages] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const refresh = () => { setPages([]); setView(undefined); setRevision(previous => previous + 1); };
  const before = pages.at(-1);
  const dateTime = (value: string) => new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ module: module.id });
    if (pending) params.set('status', 'pending');
    if (before) params.set('before', before);
    setError('');
    request<View>(`${path}&${params}`, { signal: controller.signal }).then(setView)
      .catch(error => { if (!controller.signal.aborted) setError(loadError(error)); });
    return () => controller.abort();
  }, [before, module.id, path, pending, request, revision]);

  return <section className={styles.surface}>
    <h2>{module.name}</h2>
    <p>{t(module.description)}</p>
    {!module.report && <CreateRecord {...{ module, request, path, settings, refresh }} />}
    <div className={styles.historyHeading}>
      <h3>{t(module.report ? 'Alanların son ölçümleri' : role === 'staff' ? 'Kendi kayıtlarım' : 'Mağaza kayıtları')}</h3>
      {!module.report && <label className={styles.checkbox}><input type="checkbox" checked={pending} onChange={event => {
        setPending(event.target.checked); setPages([]); setView(undefined);
      }} />{t('Yalnızca bekleyenler')}</label>}
    </div>
    {error ? <p role="alert">{t(error)} <button type="button" className="secondary" onClick={refresh}>{t('Yenile')}</button></p>
      : !view ? <p role="status">{t('Yükleniyor…')}</p>
        : module.report ? <div className={styles.heatmap}>
          {temperatureAreas.map(area => {
            const record = view.records?.find(record => record.values.area === area);
            return <div key={area} data-state={record?.observation?.state}>
              <h4>{t(area)}</h4>
              {record ? <>
                <strong>{record.values.temperature} °C</strong>
                <time dateTime={record.createdAt}>{dateTime(record.createdAt)}</time>
                <ObservationLabel observation={record.observation} />
              </> : <p>{t('Ölçüm kaydı yok.')}</p>}
            </div>;
          })}
        </div> : <>
          {!view.records?.length && <p>{t('Kayıt bulunamadı.')}</p>}
          <ul className={styles.records}>{view.records?.map(record => <li key={record.id}>
            <div className={styles.recordHeading}>
              <span>{record.actor} · <time dateTime={record.createdAt}>{dateTime(record.createdAt)}</time></span>
              <strong>{t(statuses[record.status])}</strong>
            </div>
            <dl>{module.fields.map(field => record.values[field.key] !== '' && <div key={field.key}>
              <dt>{t(field.label)}</dt><dd>{field.kind === 'datetime' ? dateTime(String(record.values[field.key])) :
                field.kind === 'select' ? choiceLabel(String(record.values[field.key])) : record.values[field.key]}</dd>
            </div>)}</dl>
            <ObservationLabel observation={record.observation} />
            {record.note && <p>{record.note}</p>}
            <details>
              <summary>{t('Tamamlanan kontroller')}</summary>
              <ul>{record.checklist.map(item => <li key={item}>{t(item)}</li>)}</ul>
            </details>
            {record.review && <div className={styles.review}>
              <span>{record.review.actor} · <time dateTime={record.review.at}>{dateTime(record.review.at)}</time></span>
              <p>{record.review.note}</p>
            </div>}
            {record.progressLog.length > 0 && <ol className={styles.progressLog}>
              {record.progressLog.map(entry => <li key={entry.at}>
                <strong>{choiceLabel(entry.state)}</strong> · {entry.actor} · <time dateTime={entry.at}>{dateTime(entry.at)}</time>
                <p>{entry.note}</p>
              </li>)}
            </ol>}
            <ProgressForm record={record} {...{ module, request, path, refresh }} />
            {canApprove && record.status === 'pending' && <ReviewForm {...{ module, request, path, refresh }}
              id={record.id} />}
          </li>)}</ul>
          <div className={styles.paging}>
            {pages.length > 0 && <button className="secondary" type="button" onClick={() => {
              setView(undefined); setPages(pages.slice(0, -1));
            }}>{t('Önceki sayfa')}</button>}
            {view.next && <button className="secondary" type="button" onClick={() => {
              setView(undefined); setPages([...pages, view.next!]);
            }}>{t('Sonraki sayfa')}</button>}
          </div>
        </>}
  </section>;
}

function ReviewForm({ module, id, request, path, refresh }: {
  module: Module; id: string; request: Request; path: string; refresh: () => void;
}) {
  const t = useTranslate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <form onSubmit={async event => {
    event.preventDefault();
    const { submitter } = event.nativeEvent as SubmitEvent;
    const status = (submitter as HTMLButtonElement | null)?.value;
    if (!status) return;
    const note = new FormData(event.currentTarget).get('note');
    setBusy(true);
    setError('');
    try {
      await request(path, { body: { action: 'review', module: module.id, id, note, status } });
      refresh();
    } catch (error) { setError(loadError(error)); }
    finally { setBusy(false); }
  }}>
    <fieldset disabled={busy} className={styles.inlineFields}>
      <legend>{t('Yönetici kararı')}</legend>
      <label>{t('Karar gerekçesi')}<input name="note" maxLength={1000} required /></label>
      <button value="approved">{t('Onayla')}</button>
      <button value="rejected" className="secondary">{t('Reddet')}</button>
    </fieldset>
    {error && <p role="alert">{t(error)}</p>}
  </form>;
}

function ProgressForm({ record, module, request, path, refresh }: {
  record: StoreOperationRecord; module: Module; request: Request; path: string; refresh: () => void;
}) {
  const t = useTranslate();
  const choiceLabel = useChoiceLabel();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const options = nextOperationStates(record);
  if (!options.length) return null;
  return <form onSubmit={async event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await request(path, { body: { action: 'progress', module: module.id, id: record.id,
        state: data.get('state'), note: data.get('note') } });
      refresh();
    } catch (error) { setError(loadError(error)); }
    finally { setBusy(false); }
  }}>
    <fieldset disabled={busy} className={styles.inlineFields}>
      <legend>{t('Durumu güncelle')}</legend>
      <label>{t('Yeni durum')}<select name="state" required defaultValue="">
        <option value="">{t('Seçin')}</option>
        {options.map(state => <option key={state} value={state}>{choiceLabel(state)}</option>)}
      </select></label>
      <label>{t('Durum notu')}<input name="note" maxLength={1000} required /></label>
      <button className="secondary">{t('Kaydet')}</button>
    </fieldset>
    {error && <p role="alert">{t(error)}</p>}
  </form>;
}
