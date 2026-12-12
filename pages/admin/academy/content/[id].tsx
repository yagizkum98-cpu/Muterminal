import type { GetServerSideProps } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AcademyShell, sendAcademy, type AcademyProps } from '../../../../components/Academy';
import { useTranslate } from '../../../../components/LanguagePicker';
import styles from '../../../../components/Academy.module.css';
import { courseHref, examRules, levels, sceneNames, statusNames, trackNames, tracks, type CourseDocument, type CourseStatus, type Track } from '../../../../lib/academy';
import { languageFromCookie } from '../../../../lib/language';
import { academySession, academyUser } from '../../../../server/academy';
import { courseForEditor } from '../../../../server/academy-content';

type Opened = NonNullable<Awaited<ReturnType<typeof courseForEditor>>>;
type Props = { opened: Opened | null; role: Track; user: NonNullable<AcademyProps['user']> };

export const getServerSideProps: GetServerSideProps<Props> = async ({ req, res, params, query }) => {
  res.setHeader('Cache-Control', 'no-store');
  const session = await academySession(req);
  if (!session) return { redirect: { destination: '/?giris=form#admin-giris', permanent: false } };
  const user = academyUser(session);
  if (!user.canEdit) return { redirect: { destination: '/academy', permanent: false } };
  const id = String(params?.id);
  const opened = id === 'new' ? null : await courseForEditor(id);
  if (!opened && id !== 'new') return { notFound: true };
  const role = opened?.course.role ?? trackNames.find(track => track === query.role) ?? 'personel';
  return { props: { opened, role, user, language: languageFromCookie(req.headers.cookie) } };
};

/* The document is edited by path, e.g. ['lessons', 0, 'en', 'title']. The server checks the whole document when it is saved. */
type Path = (string | number)[];
type Part = Record<string, unknown>;
const read = (target: unknown, path: Path): unknown => path.reduce<unknown>((value, key) => (value as Part | undefined)?.[key as string], target);
function write(target: unknown, [key, ...rest]: Path, value: unknown): unknown {
  const copy = (Array.isArray(target) ? [...target] : target ? { ...target } : typeof key === 'number' ? [] : {}) as Part;
  copy[key as string] = rest.length ? write(copy[key as string], rest, value) : value;
  return copy;
}
/** Adds, removes or moves one entry, in the Turkish list and at the same place in its English copy. */
type Change = { add: unknown } | { remove: number } | { up: number };
function arrange(items: unknown, change: Change): unknown[] {
  const list = Array.isArray(items) ? [...items] : [];
  if ('add' in change) list.push(change.add);
  else if ('remove' in change) list.splice(change.remove, 1);
  else [list[change.up - 1], list[change.up]] = [list[change.up], list[change.up - 1]];
  return list;
}

const blank = {
  frames: { scene: 'info', title: '', text: '' },
  lessons: { title: '', body: '', concepts: [{ term: '', text: '' }], steps: [], inApp: '', mistakes: [], story: '', exercise: '', summary: '' },
  simulation: { item: '', info: '', question: '', options: [{ text: '', feedback: '' }, { text: '', feedback: '' }], answer: 0 },
  questions: { prompt: '', options: ['', '', ''], answer: 0, why: '' },
};
type ListName = keyof typeof blank;
const blankCourse: CourseDocument = { module: '', icon: '📘', level: 1, minutes: 20, title: '', description: '', about: '', why: '', goals: [],
  frames: [blank.frames as CourseDocument['frames'][number]], lessons: [blank.lessons], simulation: [], questions: [] };

const tabs = { info: 'Tanıtım', frames: 'Animasyon', lessons: 'Dersler', simulation: 'Simülasyon', questions: 'Soru bankası', history: 'Sürümler' };
type Tab = keyof typeof tabs;
const sceneLabels: Record<typeof sceneNames[number], string> = { store: 'Mağaza', scan: 'Barkod okutma', product: 'Ürün', form: 'Form', calendar: 'Takvim', lock: 'Kilit', send: 'Gönderme', approve: 'Onay', info: 'Bilgi',
  truck: 'Sevkiyat', count: 'Sayım', route: 'Rota', log: 'Kayıt', chart: 'Grafik', shield: 'Güvenlik', camera: 'Kamera', logout: 'Çıkış' };

/** One entry per line. The typed text stays as it is; only filled lines go to the document. */
function Lines({ value, set, label, hint }: { value: unknown; set: (items: string[]) => void; label: string; hint?: string }) {
  const [text, setText] = useState(() => (Array.isArray(value) ? value : []).join('\n'));
  return <label>{label}<textarea rows={4} value={text} placeholder={hint} onChange={event => {
    setText(event.target.value);
    set(event.target.value.split('\n').map(line => line.trim()).filter(Boolean));
  }} /></label>;
}

export default function CourseEditor({ opened, role, user }: Props) {
  const t = useTranslate();
  const router = useRouter();
  const [saved, setSaved] = useState({ id: opened?.course.id ?? '', revision: opened?.course.revision ?? 0 });
  const [draft, setDraft] = useState<CourseDocument>(opened?.course.document ?? blankCourse);
  const [status, setStatus] = useState<CourseStatus>(opened?.course.status ?? 'draft');
  const [tab, setTab] = useState<Tab>('info');
  const [english, setEnglish] = useState(false);
  const [dirty, showDirty] = useState(false);
  const unsaved = useRef(false);
  const [busy, setBusy] = useState(false);
  // Entries get new keys when their order changes, so no field keeps the text of another entry.
  const [order, setOrder] = useState(0);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  function setDirty(value: boolean) {
    unsaved.current = value;
    showDirty(value);
  }
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (unsaved.current) event.preventDefault(); };
    const question = t('Kaydedilmemiş değişiklikler var. Sayfadan çıkılsın mı?');
    const leave = (_: string, { shallow }: { shallow: boolean }) => {
      if (shallow || !unsaved.current || confirm(question)) return;
      router.events.emit('routeChangeError');
      throw 'Kaydedilmemiş değişiklikler nedeniyle sayfada kalındı.';
    };
    window.addEventListener('beforeunload', warn);
    router.events.on('routeChangeStart', leave);
    return () => { window.removeEventListener('beforeunload', warn); router.events.off('routeChangeStart', leave); };
  }, [t]);

  function set(path: Path, value: unknown) {
    setDraft(current => write(current, path, value) as CourseDocument);
    setDirty(true);
    setMessage(null);
  }
  /** `part` holds the list `name`; its English copy, if any, is part.en[name]. */
  function change(part: Path, name: string, step: Change, answer = false) {
    setDraft(current => {
      const copy = read(current, [...part, 'en', name]);
      let next = write(current, [...part, name], arrange(read(current, [...part, name]), step));
      // A new entry has no English text yet; a missing one is reported when saving.
      if (part.length && Array.isArray(copy) && !('add' in step)) next = write(next, [...part, 'en', name], arrange(copy, step));
      const right = Number(read(current, [...part, 'answer']));
      if (answer && 'remove' in step && right >= step.remove) next = write(next, [...part, 'answer'], right === step.remove ? 0 : right - 1);
      return next as CourseDocument;
    });
    setOrder(order + 1);
    setDirty(true);
    setMessage(null);
  }
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setMessage(null);
    try { await work(); } catch (problem) { setMessage({ text: (problem as Error).message, error: true }); }
    setBusy(false);
  }
  const save = () => run(async () => {
    const result = await sendAcademy({ action: 'course-save', id: saved.id, role, revision: saved.revision, status, document: draft }) as { id: string; revision: number };
    setSaved(result);
    setDirty(false);
    setMessage({ text: 'Eğitim kaydedildi.' });
    // Refreshes the version list.
    await router.replace(`/admin/academy/content/${result.id}`, undefined, { scroll: false });
  });
  const restore = (version: number) => {
    if (confirm(t('Bu sürüme dönülsün mü? Kaydedilmemiş değişiklikler silinir.'))) void run(async () => {
      await sendAcademy({ action: 'course-restore', id: saved.id, revision: saved.revision, version });
      setDirty(false);
      location.reload();
    });
  };
  const remove = () => {
    if (confirm(t('Bu eğitim silinsin mi? Bu işlem geri alınamaz.'))) void run(async () => {
      await sendAcademy({ action: 'course-delete', id: saved.id, revision: saved.revision });
      setDirty(false);
      await router.push('/admin/academy/content');
    });
  };

  // Functions, not components: a component defined here would lose the focus at every key press.
  const text = (part: Path, name: string, label: string, rows = 0): ReactNode => {
    const path = english ? [...part, 'en', name] : [...part, name];
    const props = { value: String(read(draft, path) ?? ''), placeholder: english ? String(read(draft, [...part, name]) ?? '') : undefined,
      onChange: (event: { target: { value: string } }) => set(path, event.target.value) };
    return <label key={path.join('.')}>{t(label)}{rows ? <textarea rows={rows} {...props} /> : <input {...props} />}</label>;
  };
  const lines = (part: Path, name: string, label: string): ReactNode => {
    const path = english ? [...part, 'en', name] : [...part, name];
    return <Lines key={`${path.join('.')}-${order}-${saved.revision}`} value={read(draft, path)} set={items => set(path, items)} label={`${t(label)} · ${t('her satıra bir madde')}`}
      hint={english ? (read(draft, [...part, name]) as string[]).join('\n') : undefined} />;
  };
  const link = (part: Path, label: string): ReactNode => !english && <label>{t(label)}<input type="url" value={String(read(draft, [...part, 'video']) ?? '')} placeholder="https://www.youtube.com/watch?v=…"
    onChange={event => set([...part, 'video'], event.target.value)} /></label>;
  const tools = (part: Path, name: string, index: number, count: number, least: number, answer = false): ReactNode => !english && <div className={styles.tools}>
    {index > 0 && !answer && <button type="button" onClick={() => change(part, name, { up: index })}>↑ {t('Yukarı taşı')}</button>}
    {count > least && <button type="button" onClick={() => change(part, name, { remove: index })}>{t('Sil')}</button>}</div>;
  /** A choice with a radio button for the right one. */
  const choices = (part: Path, count: number, fields: (index: number) => ReactNode, fresh: unknown): ReactNode => <fieldset><legend>{t('Seçenekler; doğru olanı işaretleyin')}</legend>
    {Array.from({ length: count }, (_, index) => <div key={index} className={styles.choice}>
      <input type="radio" name={part.join('.')} checked={read(draft, [...part, 'answer']) === index} disabled={english} aria-label={t('Doğru seçenek: {count}', { count: index + 1 })} onChange={() => set([...part, 'answer'], index)} />
      <div>{fields(index)}</div>
      {!english && count > 2 && <button type="button" aria-label={t('Seçeneği sil: {count}', { count: index + 1 })} onClick={() => change(part, 'options', { remove: index }, true)}>✕</button>}</div>)}
    {!english && count < 5 && <button type="button" className={styles.secondary} onClick={() => change(part, 'options', { add: fresh })}>+ {t('Seçenek ekle')}</button>}</fieldset>;
  const entries = (name: ListName, least: number, title: (index: number) => string, fields: (part: Path, index: number) => ReactNode, add: string): ReactNode => <>
    {draft[name].map((_, index) => <details key={`${name}-${order}-${index}`} className={styles.entry}><summary>{index + 1}. {title(index) || t('Yeni')}</summary>
      {fields([name, index], index)}{tools([], name, index, draft[name].length, least)}</details>)}
    {!english && <button type="button" className={styles.secondary} onClick={() => change([], name, { add: blank[name] })}>+ {t(add)}</button>}
  </>;

  const panels: Record<Tab, () => ReactNode> = {
    info: () => <>
      {text([], 'title', 'Başlık')}{text([], 'description', 'Kısa açıklama', 2)}
      {!english && <div className={styles.columns}>
        <label>{t('Modül adı')}<input value={draft.module} onChange={event => set(['module'], event.target.value)} /></label>
        <label>{t('Simge')}<input value={draft.icon} onChange={event => set(['icon'], event.target.value)} /></label>
        <label>{t('Seviye')}<select value={draft.level} onChange={event => set(['level'], Number(event.target.value))}>{levels.map((level, index) => <option key={level.name} value={index + 1}>{index + 1} · {level.name}</option>)}</select></label>
        <label>{t('Süre (dakika)')}<input type="number" min={5} max={600} value={draft.minutes || ''} onChange={event => set(['minutes'], Number(event.target.value))} /></label>
      </div>}
      {text([], 'about', 'Tanıtım', 5)}{text([], 'why', 'Neden önemli?', 4)}{lines([], 'goals', 'Hedefler')}
      {text([], 'note', 'Demo veya kapsam notu (isteğe bağlı)', 2)}{link([], 'Eğitim videosu bağlantısı (isteğe bağlı)')}
    </>,
    frames: () => entries('frames', 1, index => draft.frames[index].title, part => <>
      {!english && <label>{t('Sahne')}<select value={String(read(draft, [...part, 'scene']))} onChange={event => set([...part, 'scene'], event.target.value)}>{sceneNames.map(scene => <option key={scene} value={scene}>{t(sceneLabels[scene])}</option>)}</select></label>}
      {text(part, 'title', 'Başlık')}{text(part, 'text', 'Anlatım', 3)}</>, 'Animasyon adımı ekle'),
    lessons: () => <>
      <p>{t('Katılımcının okuduğu dersler sıra numarasıyla saklanır. Yayındaki bir eğitimde dersin yerini değiştirmek yerine sona yeni ders ekleyin.')}</p>
      {entries('lessons', 1, index => draft.lessons[index].title, (part, index) => <>
        {text(part, 'title', 'Başlık')}{link(part, 'Ders videosu bağlantısı (isteğe bağlı)')}{text(part, 'body', 'Konu anlatımı', 8)}
        <fieldset><legend>{t('Kavramlar')}</legend>{draft.lessons[index].concepts.map((_, number, all) => <div key={`${order}-${number}`} className={styles.choice}>
          <div>{inner(part, 'concepts', number, 'term', 'Kavram {count}')}{inner(part, 'concepts', number, 'text', 'Kavram açıklaması {count}')}</div>
          {!english && all.length > 1 && <button type="button" aria-label={t('Kavramı sil: {count}', { count: number + 1 })} onClick={() => change(part, 'concepts', { remove: number })}>✕</button>}</div>)}
          {!english && <button type="button" className={styles.secondary} onClick={() => change(part, 'concepts', { add: { term: '', text: '' } })}>+ {t('Kavram ekle')}</button>}</fieldset>
        {lines(part, 'steps', 'Adımlar')}{text(part, 'inApp', 'MuTerminal’de nerede?', 2)}{lines(part, 'mistakes', 'Sık yapılan hatalar')}
        {text(part, 'story', 'Örnek olay', 4)}{text(part, 'exercise', 'Uygulama görevi', 3)}{text(part, 'summary', 'Ders özeti', 3)}</>, 'Ders ekle')}
    </>,
    simulation: () => entries('simulation', 0, index => draft.simulation[index].item, (part, index) => <>
      {text(part, 'item', 'Başlık')}{text(part, 'info', 'Durum', 3)}{text(part, 'question', 'Soru')}
      {choices(part, draft.simulation[index].options.length, number => <>{inner(part, 'options', number, 'text', 'Seçenek {count}')}{inner(part, 'options', number, 'feedback', 'Geri bildirim {count}')}</>, { text: '', feedback: '' })}</>, 'Simülasyon adımı ekle'),
    questions: () => <>
      <p>{t('Sınavda her seferinde {count} soru rastgele seçilir. Yayımlamak için en az {count} soru gerekir.', { count: examRules.questions })}</p>
      {entries('questions', 0, index => draft.questions[index].prompt, (part, index) => <>
        {text(part, 'prompt', 'Soru', 2)}{choices(part, draft.questions[index].options.length, number => inner(part, 'options', number, null, 'Seçenek {count}'), '')}
        {text(part, 'why', 'Doğru cevabın açıklaması', 3)}</>, 'Soru ekle')}
    </>,
    history: () => <>
      <ul className={styles.list}>{opened?.versions.map(version => <li key={version.revision}><div><strong>{t('Sürüm {count}', { count: version.revision })} · {t(statusNames[version.status])}</strong>
        <span>{new Date(version.updatedAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' })} · {version.updatedBy}</span></div>
        <span>{version.revision === saved.revision && t('Şu anki')}</span>
        {version.revision === saved.revision ? <span /> : <button type="button" className={styles.secondary} disabled={busy} onClick={() => restore(version.revision)}>{t('Bu sürüme dön')}</button>}</li>)}</ul>
      {!opened?.versions.length && <p>{t('Henüz kayıtlı değişiklik yok.')}</p>}
      <div className={styles.actions}>
        {opened?.course.builtIn && opened.course.changed && <button type="button" className={styles.secondary} disabled={busy} onClick={() => restore(0)}>{t('Hazır metne dön')}</button>}
        {opened && !opened.course.builtIn && <button type="button" className={styles.secondary} disabled={busy} onClick={remove}>{t('Eğitimi sil')}</button>}</div>
    </>,
  };
  /** A field inside a numbered list, e.g. lessons.0.en.concepts.1.term. `name` null: the entry itself is the text. */
  function inner(part: Path, list: string, index: number, name: string | null, label: string) {
    const end = name === null ? [list, index] : [list, index, name];
    const path = english ? [...part, 'en', ...end] : [...part, ...end];
    return <label key={path.join('.')}>{t(label, { count: index + 1 })}<input value={String(read(draft, path) ?? '')} placeholder={english ? String(read(draft, [...part, ...end]) ?? '') : undefined}
      onChange={event => set(path, event.target.value)} /></label>;
  }

  return <AcademyShell title={draft.title || t('Yeni eğitim')} active="content" user={user}>
    <Link className={styles.back} href="/admin/academy/content">← {t('Akademi içerik yönetimi')}</Link>
    <h1>{draft.icon} {draft.title || t('Yeni eğitim')}</h1>
    <p className={styles.lead}>{saved.id || t('Henüz kaydedilmedi')} · {t(tracks[role].name)}{saved.id && <> · <a href={courseHref(saved.id)} target="_blank" rel="noreferrer">{t('Önizle')}</a></>}</p>
    <div className={styles.saveBar}>
      <div className={styles.tabs} role="group" aria-label={t('Düzenleme dili')}>{[false, true].map(value => <button key={String(value)} type="button" aria-pressed={english === value} onClick={() => setEnglish(value)}>{value ? 'English' : 'Türkçe'}</button>)}</div>
      <select value={status} aria-label={t('Durum')} onChange={event => { setStatus(event.target.value as CourseStatus); setDirty(true); }}>
        {(Object.keys(statusNames) as CourseStatus[]).map(name => <option key={name} value={name}>{t(statusNames[name])}</option>)}</select>
      <button type="button" className="button" disabled={busy || !dirty} onClick={save}>{t('Kaydet')}</button>
      {message ? <p className={message.error ? styles.error : styles.success} role={message.error ? 'alert' : 'status'}>{t(message.text)}</p> : dirty && <p>{t('Kaydedilmemiş değişiklikler var.')}</p>}
    </div>
    <div className={styles.tabs} role="group" aria-label={t('Bölüm seç')}>{(Object.keys(tabs) as Tab[]).map(name => <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>{t(tabs[name])}</button>)}</div>
    {english && tab !== 'history' && <p className={styles.notice}>{t('İngilizce metni yazın; soluk yazı Türkçe karşılığıdır. Bir bölümü boş bırakırsanız İngilizce kullananlar Türkçesini görür.')}</p>}
    <div className={`${styles.panel} ${styles.form}`}>{panels[tab]()}</div>
  </AcademyShell>;
}
