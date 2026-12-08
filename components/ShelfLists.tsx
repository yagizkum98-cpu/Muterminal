import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  countTypes, displayBarcode, eanBars, labelReasons, listStatuses, maxLabels, maxListItems, moduleStatuses, recountType,
  type CountItem, type LabelItem, type ListModule, type ListStatus, type ProductLookup, type ReferenceSource, type ShelfList, type ShelfTarget,
} from '../lib/shelf-lists';
import type { PanelRole } from '../server/panels';
import { useLanguage, useTranslate } from './LanguagePicker';
import styles from './StoreOperations.module.css';
import TraceCamera from './TraceCamera';

type Request = <T>(path: string, options?: { body?: Record<string, unknown>; signal?: AbortSignal }) => Promise<T>;
type View = { lists: ShelfList[]; totals: { status: ListStatus; lists: number; products: number }[]; next: string | null; labelEnabled: boolean };
type Draft = { barcode: string; name: string; quantity: string; reason: string; expected: string; source: ReferenceSource | null; unlabelled: boolean };
type Props = {
  module: ListModule; request: Request; path: string; role: PanelRole; canApprove: boolean; newId: () => string;
};

const sources: Record<ReferenceSource, string> = { target: 'Hedef raf adedi', verified: 'Son doğrulanmış sayım', manual: 'Elle girildi' };
const message = (error: unknown) => error instanceof Error ? error.message : 'İşlem tamamlanamadı.';
const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
const difference = (item: CountItem) => item.expected === null ? null : item.counted - item.expected;
const signed = (value: number) => value > 0 ? `+${value}` : String(value).replace('-', '−');
const emptyDraft: Draft = { barcode: '', name: '', quantity: '', reason: labelReasons[0], expected: '', source: null, unlabelled: false };

export default function ShelfLists(props: Props) {
  const { module, request, path, role, canApprove } = props;
  const t = useTranslate();
  const [view, setView] = useState<View>();
  const [departments, setDepartments] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<ListStatus | ''>('');
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [pages, setPages] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [recount, setRecount] = useState<ShelfList<CountItem>>();
  const before = pages.at(-1);
  const refresh = useCallback(() => { setPages([]); setRevision(previous => previous + 1); }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ module });
    if (status) params.set('status', status);
    if (before) params.set('before', before);
    setError('');
    request<View>(`${path}&${params}`, { signal: controller.signal }).then(setView)
      .catch(error => { if (!controller.signal.aborted) setError(message(error)); });
    return () => controller.abort();
  }, [before, module, path, request, revision, status]);
  useEffect(() => {
    if (module !== 'shelf-count') return;
    const controller = new AbortController();
    request<Record<string, string>>('/api/departments', { signal: controller.signal }).then(setDepartments)
      .catch(error => { if (!controller.signal.aborted) setError(message(error)); });
    return () => controller.abort();
  }, [module, request]);

  const label = module === 'label';
  const lists = view?.lists.filter(list => !onlyDifferences || label || (list.items as CountItem[]).some(difference));
  return <section className={styles.surface}>
    <h2>{label ? t('Etiket Yönetimi') : t('Raf Sayımı')}</h2>
    <p>{label ? t('Etiketi olmayan, eksik veya hasarlı ürünleri okutun; liste tek talep olarak şube yöneticisine gider.')
      : t('Raf adedi, mağazanın toplam stokundan ayrıdır. Sayım; hedef raf adediyle veya son doğrulanmış raf sayımıyla karşılaştırılır.')}</p>
    <ListForm key={recount?.id ?? 'new'} {...props} departments={departments} labelEnabled={view?.labelEnabled ?? false} recount={recount}
      onSaved={() => { setRecount(undefined); refresh(); }} onCancel={() => setRecount(undefined)} />

    <div className={styles.historyHeading}>
      <h3>{role === 'staff' ? t(label ? 'Etiket taleplerim' : 'Sayımlarım') : t(label ? 'Etiket talepleri ve baskı' : 'Raf sayımları')}</h3>
      {!label && <label className={styles.checkbox}><input type="checkbox" checked={onlyDifferences}
        onChange={event => setOnlyDifferences(event.target.checked)} />{t('Yalnızca farklı olanlar')}</label>}
    </div>
    <div className={styles.filters} role="group" aria-label={t('Durum')}>
      <button type="button" aria-pressed={!status} onClick={() => { setStatus(''); setPages([]); }}>{t('Tümü')}</button>
      {moduleStatuses[module].map(option => {
        const total = view?.totals.find(item => item.status === option);
        return <button key={option} type="button" aria-pressed={status === option} onClick={() => { setStatus(option); setPages([]); }}
          title={total && t('{count} ürün', { count: total.products })}>{t(listStatuses[option])} · {total?.lists ?? 0}</button>;
      })}
    </div>
    {error && <p role="alert">{t(error)} <button type="button" className="secondary" onClick={refresh}>{t('Yenile')}</button></p>}
    {!view && !error && <p role="status">{t('Yükleniyor…')}</p>}
    {lists && !lists.length && <p>{t('Kayıt bulunamadı.')}</p>}
    <ul className={styles.records}>{lists?.map(list => <ListRecord key={`${list.id}:${list.status}:${revision}`} list={list} departments={departments}
      {...{ module, request, path, role, canApprove, refresh }} onRecount={() => setRecount(list as ShelfList<CountItem>)} />)}</ul>
    <div className={styles.paging}>
      {pages.length > 0 && <button className="secondary" type="button" onClick={() => setPages(pages.slice(0, -1))}>{t('Önceki sayfa')}</button>}
      {view?.next && <button className="secondary" type="button" onClick={() => setPages([...pages, view.next!])}>{t('Sonraki sayfa')}</button>}
    </div>
    {!label && role !== 'staff' && <ShelfTargets {...{ request, path, revision }} />}
  </section>;
}

function ListForm({ module, request, path, newId, departments, labelEnabled, recount, onSaved, onCancel }: Props & {
  departments: Record<string, string>; labelEnabled: boolean; recount?: ShelfList<CountItem>; onSaved: () => void; onCancel: () => void;
}) {
  const t = useTranslate();
  const label = module === 'label';
  const [header, setHeader] = useState<{ department: string; shelf: string; countType: string }>({
    department: recount?.department ?? '', shelf: recount?.shelf ?? '', countType: recount ? recountType : countTypes[0] });
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [items, setItems] = useState<Draft[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const quantity = useRef<HTMLInputElement>(null);
  const barcode = useRef<HTMLInputElement>(null);
  const attempt = useRef<{ payload: string; id: string } | null>(null);
  const waiting = recount?.items.filter(item => !items.some(added => added.barcode === item.barcode)) ?? [];

  useEffect(() => { if (recount) form.current?.scrollIntoView({ behavior: 'smooth' }); }, [recount]);

  async function find(code: string) {
    if (!code.trim()) return;
    setError('');
    try {
      const params = new URLSearchParams({ module, barcode: code.trim(), ...(!label && { shelf: header.shelf }) });
      const { product } = await request<{ product: ProductLookup }>(`${path}&${params}`);
      // Ignore the answer if another barcode was read meanwhile.
      setDraft(current => current.barcode.trim() !== code.trim() ? current : { ...current, barcode: product.barcode,
        name: product.name ?? (recount?.items.find(item => item.barcode === product.barcode)?.name || current.name),
        expected: product.expected === null ? '' : String(product.expected), source: product.source });
      quantity.current?.focus();
    } catch (error) { setError(message(error)); }
  }

  function add(event: FormEvent) {
    event.preventDefault();
    setStatus('');
    setError('');
    const others = items.filter(item => item.barcode !== draft.barcode);
    if (others.length >= maxListItems) return setError('Listeye en fazla 50 ürün eklenebilir.');
    setItems([...others, draft]);
    setDraft({ ...emptyDraft, reason: draft.reason });
    barcode.current?.focus();
  }

  async function send() {
    const body = { action: 'list', module, note, ...(!label && { ...header, recountOf: recount?.id }),
      items: items.map(item => label ? { barcode: item.barcode, name: item.name, quantity: Number(item.quantity), reason: item.reason }
        : { barcode: item.barcode, name: item.name, counted: Number(item.quantity), expected: item.expected === '' ? null : Number(item.expected),
          unlabelled: item.unlabelled }) };
    const payload = JSON.stringify(body);
    if (attempt.current?.payload !== payload) attempt.current = { payload, id: newId() };
    setBusy(true);
    setError('');
    try {
      await request(path, { body: { ...body, id: attempt.current.id } });
      attempt.current = null;
      setItems([]);
      setNote('');
      setStatus(label ? 'Etiket talebi yöneticinize gönderildi.' : 'Sayım yöneticinize gönderildi.');
      onSaved();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  const shelfLocked = Boolean(recount) || items.length > 0;
  return <form ref={form} onSubmit={add}>
    <fieldset className={styles.create} disabled={busy}>
      <legend>{recount ? t('Yeniden sayım') : label ? t('Etiket talep et') : t('Yeni sayım')}</legend>
      {!label && <div className={styles.inputs}>
        <label>{t('Reyon')}<select required value={header.department} disabled={shelfLocked} onChange={event => setHeader({ ...header, department: event.target.value })}>
          <option value="">{t('Seçin')}</option>
          {Object.entries(departments).map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}
        </select></label>
        <label>{t('Raf kodu')}<input required maxLength={40} value={header.shelf} disabled={shelfLocked} placeholder="A-01"
          onChange={event => setHeader({ ...header, shelf: event.target.value })} /></label>
        <label>{t('Sayım türü')}<select value={header.countType} disabled={Boolean(recount)} onChange={event => setHeader({ ...header, countType: event.target.value })}>
          {countTypes.map(type => <option key={type} value={type}>{t(type)}</option>)}
        </select></label>
      </div>}
      {waiting.length > 0 && <p>{t('Yeniden sayılacak ürünler')}: {waiting.map(item => item.name).join(', ')}</p>}
      <div className={styles.inputs}>
        <label>{t('Barkod')}<input ref={barcode} required maxLength={80} value={draft.barcode} autoComplete="off"
          onChange={event => setDraft({ ...draft, barcode: event.target.value, source: null })}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void find(draft.barcode); } }}
          onBlur={() => { if (!draft.name) void find(draft.barcode); }} /></label>
        <label>{t('Ürün adı')}<input required maxLength={150} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
        {!label && <label>{t('Beklenen raf adedi')}<input type="number" min={0} max={1_000_000} value={draft.expected}
          readOnly={draft.source !== null} onChange={event => setDraft({ ...draft, expected: event.target.value })} />
        {draft.source && <small>{t(sources[draft.source])}</small>}</label>}
        <label>{label ? t('Etiket adedi') : t('Sayılan raf adedi')}<input ref={quantity} type="number" required min={label ? 1 : 0}
          max={label ? maxLabels : 1_000_000} value={draft.quantity} onChange={event => setDraft({ ...draft, quantity: event.target.value })} /></label>
        {label && <label>{t('Talep nedeni')}<select value={draft.reason} onChange={event => setDraft({ ...draft, reason: event.target.value })}>
          {labelReasons.map(reason => <option key={reason} value={reason}>{t(reason)}</option>)}
        </select></label>}
      </div>
      {!label && labelEnabled && <label className={styles.checkbox}><input type="checkbox" checked={draft.unlabelled}
        onChange={event => setDraft({ ...draft, unlabelled: event.target.checked })} />{t('Rafta etiketi yok, etiket talebi de oluştur')}</label>}
      <div className={styles.paging}>
        <TraceCamera disabled={busy} onRead={code => { setDraft(current => ({ ...current, barcode: code, name: '', source: null })); void find(code); }} />
        <button>{t('Listeye ekle')}</button>
      </div>

      {items.length > 0 && <>
        <div className={styles.tableWrap}><table className={styles.items}>
          <thead><tr><th>{t('Ürün')}</th>{!label && <th>{t('Beklenen')}</th>}<th>{label ? t('Adet') : t('Sayılan')}</th>
            <th>{label ? t('Neden') : t('Fark')}</th><th /></tr></thead>
          <tbody>{items.map(item => <tr key={item.barcode}>
            <td>{item.name}<small>{displayBarcode(item.barcode)}</small>{item.unlabelled && <small>{t('Etiket yok')}</small>}</td>
            {!label && <td>{item.expected || '—'}</td>}
            <td>{item.quantity}</td>
            <td>{label ? t(item.reason) : <Difference value={item.expected === '' ? null : Number(item.quantity) - Number(item.expected)} />}</td>
            <td><button type="button" className="secondary" aria-label={t('{name} ürününü listeden çıkar', { name: item.name })}
              onClick={() => setItems(items.filter(other => other !== item))}>{t('Çıkar')}</button></td>
          </tr>)}</tbody>
        </table></div>
        <label>{t('Personel notu')}<textarea rows={2} maxLength={1000} value={note} onChange={event => setNote(event.target.value)} /></label>
        <button type="button" onClick={() => void send()}>{label
          ? t('Talebi yöneticiye gönder ({products} ürün, {labels} etiket)', { products: items.length, labels: items.reduce((sum, item) => sum + Number(item.quantity), 0) })
          : t('Sayımı yöneticiye gönder ({products} ürün)', { products: items.length })}</button>
      </>}
      {recount && <button type="button" className="secondary" onClick={onCancel}>{t('Vazgeç')}</button>}
    </fieldset>
    {error && <p role="alert">{t(error)}</p>}
    {status && <p role="status">{t(status)}</p>}
  </form>;
}

function Difference({ value }: { value: number | null }) {
  const t = useTranslate();
  if (value === null) return <span className={styles.observation}>{t('Referans yok')}</span>;
  return <span className={styles.observation} data-state={value ? 'alert' : 'normal'}>{signed(value)}</span>;
}

function ListRecord({ list, module, request, path, role, canApprove, departments, refresh, onRecount }: Omit<Props, 'newId'> & {
  list: ShelfList; departments: Record<string, string>; refresh: () => void; onRecount: () => void;
}) {
  const t = useTranslate();
  const language = useLanguage();
  const label = module === 'label';
  const labels = list.items as LabelItem[];
  const counts = list.items as CountItem[];
  const [edits, setEdits] = useState(() => labels.map(item => ({ quantity: String(item.quantity), price: item.price ? (item.price / 100).toFixed(2) : '' })));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [printed, setPrinted] = useState(false);
  const dateTime = (value: string) => new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
  const manages = canApprove && role !== 'staff';
  const editing = label && manages && list.status === 'reviewing';

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    setError('');
    try {
      await request(path, { body: { module, id: list.id, ...body } });
      refresh();
    } catch (error) { setError(message(error)); setBusy(false); }
  }
  const move = (status: ListStatus, items?: unknown) => void post({ action: 'list-status', status, note, ...(items !== undefined && { items }) });
  function refuse(status: ListStatus) {
    if (!note.trim()) return setError('Gerekçe yazın.');
    move(status);
  }
  function approveLabels() {
    const items = labels.map((item, index) => ({ barcode: item.barcode, quantity: Number(edits[index].quantity),
      price: Math.round(Number(edits[index].price) * 100) }));
    if (items.some(item => item.quantity > 0 && !(item.price > 0))) return setError('Basılacak her ürünün fiyatını doğrulayın.');
    move('approved', items);
  }

  return <li>
    <div className={styles.recordHeading}>
      <span>{list.actor} · <time dateTime={list.createdAt}>{dateTime(list.createdAt)}</time></span>
      <strong>{t(listStatuses[list.status])}</strong>
    </div>
    {!label && <p>{t(departments[list.department!] ?? list.department!)} / <strong>{list.shelf}</strong> · {t(list.countType!)}</p>}
    <div className={styles.tableWrap}><table className={styles.items}>
      <thead><tr><th>{t('Ürün')}</th>{label ? <><th>{t('Neden')}</th><th>{t('Adet')}</th><th>{t('Fiyat')}</th></>
        : <><th>{t('Beklenen')}</th><th>{t('Sayılan')}</th><th>{t('Fark')}</th></>}</tr></thead>
      <tbody>{label ? labels.map((item, index) => <tr key={item.barcode}>
        <td>{item.name}<small>{displayBarcode(item.barcode)}</small></td>
        <td>{t(item.reason)}</td>
        <td>{editing ? <input type="number" min={0} max={maxLabels} value={edits[index].quantity} aria-label={`${item.name}: ${t('Etiket adedi')}`}
          onChange={event => setEdits(edits.map((edit, other) => other === index ? { ...edit, quantity: event.target.value } : edit))} /> : item.quantity}</td>
        <td>{editing && item.priceSource !== 'catalog' ? <input type="number" min={0.01} step={0.01} value={edits[index].price} aria-label={`${item.name}: ${t('Fiyat')}`}
          onChange={event => setEdits(edits.map((edit, other) => other === index ? { ...edit, price: event.target.value } : edit))} />
          : item.price ? money.format(item.price / 100) : '—'}
        {item.priceSource && <small>{t(item.priceSource === 'catalog' ? 'Ürün kataloğu' : 'Yönetici doğruladı')}</small>}</td>
      </tr>) : counts.map(item => <tr key={item.barcode}>
        <td>{item.name}<small>{displayBarcode(item.barcode)}</small>{item.unlabelled && <small>{t('Etiket yok')}</small>}</td>
        <td>{item.expected ?? '—'}{item.source && <small>{t(sources[item.source])}</small>}</td>
        <td>{item.counted}</td>
        <td><Difference value={difference(item)} />
          {item.differenceId ? <small>{t('MuDifference’a aktarıldı')}</small>
            : manages && list.status === 'approved' && Boolean(difference(item)) && <DifferenceForm busy={busy}
              onSend={values => void post({ action: 'difference', barcode: item.barcode, ...values })} />}</td>
      </tr>)}</tbody>
    </table></div>
    {editing && <p>{t('Katalogda geçerli fiyatı olmayan ürünlerin fiyatını yetkili sistemden kontrol edip girin. Basılmayacak ürünün adedini 0 yapın.')}</p>}
    {list.note && <p>{list.note}</p>}
    {list.log.length > 0 && <ol className={styles.progressLog}>{list.log.map(entry => <li key={entry.at}>
      <strong>{t(listStatuses[entry.status])}</strong> · {entry.actor} · <time dateTime={entry.at}>{dateTime(entry.at)}</time>
      {entry.note && <p>{entry.note}</p>}
    </li>)}</ol>}

    {manages && (list.status === 'pending' || list.status === 'reviewing') && <fieldset disabled={busy} className={styles.inlineFields}>
      <legend>{t('Yönetici kararı')}</legend>
      <label>{t('Karar gerekçesi')}<input maxLength={1000} value={note} onChange={event => setNote(event.target.value)} /></label>
      {label ? <>
        {list.status === 'pending' ? <button type="button" onClick={() => move('reviewing')}>{t('İncelemeye al')}</button>
          : <button type="button" onClick={approveLabels}>{t('Onayla ve baskı kuyruğuna al')}</button>}
        <button type="button" className="secondary" onClick={() => refuse('rejected')}>{t('Reddet')}</button>
      </> : <>
        <button type="button" onClick={() => move('approved')}>{t('Onayla')}</button>
        <button type="button" className="secondary" onClick={() => refuse('recount')}>{t('Yeniden sayım iste')}</button>
      </>}
    </fieldset>}
    {label && manages && list.status === 'approved' && <div className={styles.paging}>
      <button type="button" disabled={busy} onClick={() => { printLabels(labels); setPrinted(true); }}>{t('Etiketleri yazdır')}</button>
      <button type="button" className="secondary" disabled={busy || !printed} onClick={() => move('printed', labels)}>{t('Yazdırıldı olarak işaretle')}</button>
    </div>}
    {label && list.status === 'printed' && (manages || role === 'staff') && <button type="button" disabled={busy}
      onClick={() => move('completed')}>{t('Etiketler rafa yerleştirildi')}</button>}
    {!label && list.status === 'recount' && <button type="button" onClick={onRecount}>{t('Yeniden say')}</button>}
    {error && <p role="alert">{t(error)}</p>}
  </li>;
}

function DifferenceForm({ busy, onSend }: { busy: boolean; onSend: (values: { lot: string; systemStock: number; physicalStock: number }) => void }) {
  const t = useTranslate();
  return <details>
    <summary>{t('MuDifference’a aktar')}</summary>
    <form onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      onSend({ lot: String(data.get('lot')), systemStock: Number(data.get('systemStock')), physicalStock: Number(data.get('physicalStock')) });
    }}>
      <p>{t('Stok farkı mağaza toplamıyla açılır; raf adedi toplam stok yerine geçmez.')}</p>
      <label>{t('Lot')}<input name="lot" required maxLength={80} /></label>
      <label>{t('Sistem stoku (mağaza toplamı)')}<input name="systemStock" type="number" min={0} required /></label>
      <label>{t('Fiziksel sayım (mağaza toplamı)')}<input name="physicalStock" type="number" min={0} required /></label>
      <button disabled={busy}>{t('Fark kaydı aç')}</button>
    </form>
  </details>;
}

function ShelfTargets({ request, path, revision }: { request: Request; path: string; revision: number }) {
  const t = useTranslate();
  const [targets, setTargets] = useState<ShelfTarget[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback((signal?: AbortSignal) => request<{ targets: ShelfTarget[] }>(`${path}&module=shelf-count&view=targets`, { signal })
    .then(result => setTargets(result.targets)).catch(error => { if (!signal?.aborted) setError(message(error)); }), [path, request]);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, revision]);

  async function save(body: Record<string, unknown>) {
    setBusy(true);
    setError('');
    try {
      await request(path, { body: { action: 'shelf-target', ...body } });
      await load();
      return true;
    } catch (error) { setError(message(error)); return false; }
    finally { setBusy(false); }
  }
  return <details className={styles.targets}>
    <summary>{t('Raf tanımları')}</summary>
    <form onSubmit={async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      if (await save({ shelf: data.get('shelf'), barcode: data.get('barcode'), name: data.get('name'), target: Number(data.get('target')) })) form.reset();
    }}>
      <fieldset disabled={busy} className={styles.inlineFields}>
        <legend>{t('Hedef raf adedi tanımla')}</legend>
        <label>{t('Raf kodu')}<input name="shelf" required maxLength={40} /></label>
        <label>{t('Barkod')}<input name="barcode" required maxLength={80} /></label>
        <label>{t('Ürün adı')}<input name="name" required maxLength={150} /></label>
        <label>{t('Hedef raf adedi')}<input name="target" type="number" min={0} max={1_000_000} required /></label>
        <button>{t('Kaydet')}</button>
      </fieldset>
    </form>
    {error && <p role="alert">{t(error)}</p>}
    {targets && (targets.length ? <div className={styles.tableWrap}><table className={styles.items}>
      <thead><tr><th>{t('Raf kodu')}</th><th>{t('Ürün')}</th><th>{t('Hedef raf adedi')}</th><th>{t('Son doğrulanmış sayım')}</th><th /></tr></thead>
      <tbody>{targets.map(item => <tr key={`${item.shelf}:${item.barcode}`}>
        <td>{item.shelf}</td><td>{item.name}<small>{displayBarcode(item.barcode)}</small></td><td>{item.target ?? '—'}</td><td>{item.verified ?? '—'}</td>
        <td>{item.target !== null && <button type="button" className="secondary" disabled={busy}
          onClick={() => void save({ ...item, target: null })}>{t('Hedefi kaldır')}</button>}</td>
      </tr>)}</tbody>
    </table></div> : <p>{t('Henüz raf tanımı yok.')}</p>)}
  </details>;
}

/** Prints the labels from a hidden frame, so only the labels reach the printer. */
function printLabels(items: LabelItem[]) {
  document.getElementById('mu-label-print')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'mu-label-print';
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  document.body.append(frame);
  const page = frame.contentDocument!;
  const style = page.createElement('style');
  style.textContent = `@page{margin:8mm}body{margin:0;font-family:Arial,sans-serif;color:#000;display:flex;flex-wrap:wrap;align-content:flex-start;gap:2mm}
    article{box-sizing:border-box;width:60mm;height:38mm;padding:2mm 3mm;border:.2mm dashed #999;break-inside:avoid;overflow:hidden;
      display:flex;flex-direction:column;justify-content:space-between}
    h1{margin:0;font-size:10pt;line-height:1.15;max-height:2.3em;overflow:hidden}strong{font-size:20pt;line-height:1;text-align:right}
    svg{display:block;height:9mm;width:42mm}p{margin:0;font-size:8pt;letter-spacing:.5px}`;
  page.head.append(style);
  for (const item of items) {
    for (let copy = 0; copy < item.quantity; copy++) {
      const label = page.createElement('article');
      const name = page.createElement('h1');
      name.textContent = item.name;
      const price = page.createElement('strong');
      price.textContent = money.format((item.price ?? 0) / 100);
      const code = page.createElement('div');
      const bars = eanBars(item.barcode);
      if (bars) {
        const svg = page.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', `0 0 ${bars.length} 20`);
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.setAttribute('shape-rendering', 'crispEdges');
        const path = page.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', Array.from(bars.matchAll(/1+/g), run => `M${run.index} 0h${run[0].length}v20h-${run[0].length}z`).join(''));
        svg.append(path);
        code.append(svg);
      }
      const digits = page.createElement('p');
      digits.textContent = displayBarcode(item.barcode);
      code.append(digits);
      label.append(name, price, code);
      page.body.append(label);
    }
  }
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
}
