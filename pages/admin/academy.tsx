import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { useState, type FormEvent } from 'react';
import LanguagePicker, { useTranslate } from '../../components/LanguagePicker';
import styles from '../../components/Academy.module.css';
import { tracks, type Track } from '../../lib/academy';
import { languageFromCookie } from '../../lib/language';
import { academyReport, academyUser, canManage, courses } from '../../server/academy';
import { getSession } from '../../server/application';

type Report = Awaited<ReturnType<typeof academyReport>>;
type Props = { report: Report; panel: string; titles: { id: string; title: string }[] };

export const getServerSideProps: GetServerSideProps<Props> = async ({ req, res, query }) => {
  res.setHeader('Cache-Control', 'no-store');
  const session = await getSession(req);
  if (!session) return { redirect: { destination: '/?giris=form#admin-giris', permanent: false } };
  if (!canManage(session)) return { redirect: { destination: '/academy', permanent: false } };
  return { props: { report: await academyReport(session, query.store), panel: academyUser(session).panel,
    titles: courses.map(({ id, title }) => ({ id, title })), language: languageFromCookie(req.headers.cookie) } };
};

const shortDate = (date: string) => date.split('-').reverse().join('.');
const activity = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeZone: 'Europe/Istanbul' });

export default function AcademyManagement({ report, panel, titles }: Props) {
  const t = useTranslate();
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const { people, stores, store } = report;
  const titleOf = (id: string) => titles.find(course => course.id === id)?.title ?? id;

  async function post(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setMessage(null);
    const response = await fetch('/api/academy', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ store, ...body }) }).catch(() => null);
    if (response?.ok) {
      await router.replace(router.asPath, undefined, { scroll: false });
      setMessage({ text: done });
    } else {
      const result = await response?.json().catch(() => null);
      setMessage({ text: result?.error ?? 'İşlem tamamlanamadı. Lütfen tekrar deneyin.', error: true });
    }
    setBusy(false);
    return response?.ok === true;
  }
  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (!selected.length) return setMessage({ text: 'Listeden en az bir kişi seçin.', error: true });
    if (await post({ action: 'assign', accounts: selected, course: fields.get('course'), dueDate: fields.get('dueDate') }, 'Eğitim atandı.')) setSelected([]);
  }
  function changeStore(id: string) {
    setSelected([]);
    setMessage(null);
    void router.push({ pathname: '/admin/academy', query: { store: id } });
  }

  return <div className={styles.page}>
    <Head><title>{`${t('Eğitim yönetimi')} | MuTerminal Akademi`}</title><link rel="stylesheet" href="/public.css" /></Head>
    <header className={styles.header}>
      <div className={`wrap ${styles.headerRow}`}>
        <a className="brand" href="/academy"><img src="/muterminal-barcode-mark.svg" width="56" height="38" alt="" /><span>MuTerminal Akademi</span></a>
        <div className="header-tools"><LanguagePicker /><a className="button" href={panel}>{t('Panelime dön')}</a></div>
      </div>
      <nav className={`wrap ${styles.nav}`} aria-label={t('Akademi menüsü')}>
        <a href="/academy">{t('Akademi')}</a><a href="/academy/courses">{t('Eğitimler')}</a><a href="/admin/academy" aria-current="page">{t('Eğitim yönetimi')}</a></nav>
    </header>
    <main className={`wrap ${styles.main}`}>
      <h1>{t('Eğitim yönetimi')}</h1>
      <p className={styles.lead}>{t('Kişileri seçip eğitim atayın; ilerlemelerini, sınav denemelerini ve belgelerini izleyin.')}</p>
      <form className={styles.manage} onSubmit={assign}>
        <label>{t('Mağaza')}<select value={store ?? ''} onChange={event => changeStore(event.target.value)}>
          {stores.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>
        <label>{t('Eğitim')}<select name="course">
          {(Object.keys(tracks) as Track[]).map(track => <option key={track} value={track}>{t('Tüm program')}: {t(tracks[track].name)}</option>)}
          {titles.map(course => <option key={course.id} value={course.id}>{course.title}</option>)}</select></label>
        <label>{t('Son tarih (isteğe bağlı)')}<input name="dueDate" type="date" /></label>
        <button className="button" disabled={busy || !people.length}>{t('Seçilenlere ata ({count})', { count: selected.length })}</button>
      </form>
      {message && <p className={message.error ? styles.error : styles.success} role={message.error ? 'alert' : 'status'}>{t(message.text)}</p>}
      {people.length ? <div className={styles.tableWrap}><table className={styles.table}>
        <thead><tr>
          <th><input type="checkbox" aria-label={t('Tümünü seç')} checked={selected.length === people.length}
            onChange={event => setSelected(event.target.checked ? people.map(person => person.account) : [])} /></th>
          <th>{t('Kişi')}</th><th>{t('Program ilerlemesi')}</th><th>{t('Atanan eğitimler')}</th><th>{t('Sınav denemesi')}</th><th>{t('Son çalışma')}</th><th>{t('Puan')}</th><th>{t('Sertifika')}</th>
        </tr></thead>
        <tbody>{people.map(person => {
          const open = person.assignments.filter(item => !item.done);
          const late = open.filter(item => item.late).length;
          return <tr key={person.account}>
            <td><input type="checkbox" aria-label={person.name} checked={selected.includes(person.account)}
              onChange={event => setSelected(event.target.checked ? [...selected, person.account] : selected.filter(account => account !== person.account))} /></td>
            <td><strong>{person.name}</strong><small>{t(person.role === 'manager' ? 'Yönetici' : 'Personel')} · {person.account}</small></td>
            <td>{person.finished} / {person.total}<div className={styles.bar}><span style={{ width: `${Math.round(person.finished / person.total * 100)}%` }} /></div></td>
            <td>{person.assignments.length ? <details><summary>{t('{open} açık, {late} gecikmiş', { open: open.length, late })}</summary>
              <ul>{person.assignments.map(item => <li key={item.courseId} data-late={item.late || undefined}>
                <span>{item.done ? '✓ ' : ''}{titleOf(item.courseId)}{item.dueDate && ` · ${shortDate(item.dueDate)}`}</span>
                {!item.done && <button type="button" disabled={busy} aria-label={`${person.name}, ${titleOf(item.courseId)}: ${t('Kaldır')}`}
                  onClick={() => post({ action: 'unassign', accounts: [person.account], course: item.courseId }, 'Atama kaldırıldı.')}>{t('Kaldır')}</button>}
              </li>)}</ul></details> : '—'}</td>
            <td>{person.attempts}</td>
            <td>{person.lastActivity ? activity.format(new Date(person.lastActivity)) : '—'}</td>
            <td>{person.points}</td><td>{person.certificates}</td>
          </tr>;
        })}</tbody>
      </table></div> : <p className={styles.notice}>{t('Bu mağazada etkin personel hesabı yok.')}</p>}
    </main>
  </div>;
}
