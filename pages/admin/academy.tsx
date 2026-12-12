import type { GetServerSideProps } from 'next';
import { useRouter } from 'next/router';
import { useState, type FormEvent } from 'react';
import { AcademyShell, sendAcademy, type AcademyProps } from '../../components/Academy';
import { useTranslate } from '../../components/LanguagePicker';
import styles from '../../components/Academy.module.css';
import { trackNames, tracks } from '../../lib/academy';
import { languageFromCookie } from '../../lib/language';
import { academySession, academyReport, academyUser, canManage } from '../../server/academy';
import { localized, published } from '../../server/academy-content';

type Report = Awaited<ReturnType<typeof academyReport>>;
type Props = { report: Report; user: NonNullable<AcademyProps['user']>; titles: { id: string; title: string }[] };

export const getServerSideProps: GetServerSideProps<Props> = async ({ req, res, query }) => {
  res.setHeader('Cache-Control', 'no-store');
  const session = await academySession(req);
  if (!session) return { redirect: { destination: '/?giris=form#admin-giris', permanent: false } };
  if (!canManage(session)) return { redirect: { destination: '/academy', permanent: false } };
  const language = languageFromCookie(req.headers.cookie);
  const [report, courses] = await Promise.all([academyReport(session, query.store), published()]);
  return { props: { report, user: academyUser(session), titles: courses.map(course => ({ id: course.id, title: localized(course, language).title })), language } };
};

const shortDate = (date: string) => date.split('-').reverse().join('.');
const activity = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeZone: 'Europe/Istanbul' });

/** A leading = + - @ would run as a formula when the file is opened in a spreadsheet. */
const cell = (value: string | number | null) => `"${String(value ?? '').replace(/^([=+\-@\t\r])/, "'$1").replaceAll('"', '""')}"`;

export default function AcademyManagement({ report, user, titles }: Props) {
  const t = useTranslate();
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const { people, stores, store } = report;
  const titleOf = (id: string) => titles.find(course => course.id === id)?.title ?? id;
  const roleOf = (role: string) => t(role === 'manager' ? 'Yönetici' : 'Personel');
  const storeName = stores.find(option => option.id === store)?.name ?? '';
  const weakTopics = [...new Set(people.flatMap(person => person.weak))]
    .map(id => ({ id, count: people.filter(person => person.weak.includes(id)).length })).sort((a, b) => b.count - a.count).slice(0, 5);

  async function post(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setMessage(null);
    let ok = true;
    try {
      await sendAcademy({ store, ...body });
      await router.replace(router.asPath, undefined, { scroll: false });
      setMessage({ text: done });
    } catch (problem) {
      ok = false;
      setMessage({ text: (problem as Error).message, error: true });
    }
    setBusy(false);
    return ok;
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
  function download() {
    const head = ['Kişi', 'Hesap', 'Görev', 'Seviye', 'Tamamlanan eğitim', 'Toplam eğitim', 'Ortalama puan', 'Sınav denemesi', 'Simülasyon', 'XP', 'Sertifika', 'Açık atama', 'Geciken atama', 'Geliştirilecek konular', 'Son çalışma'];
    const rows = people.map(person => [person.name, person.account, roleOf(person.role), person.level, person.finished, person.total, person.average, person.attempts, person.simulations, person.points,
      person.certificates, person.assignments.filter(item => !item.done).length, person.assignments.filter(item => item.late).length, person.weak.map(titleOf).join(', '),
      person.lastActivity ? activity.format(new Date(person.lastActivity)) : '']);
    // The byte order mark and the semicolon let Excel open Turkish text in columns.
    const file = URL.createObjectURL(new Blob(['﻿', [head.map(title => t(title)), ...rows].map(row => row.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const link = Object.assign(document.createElement('a'), { href: file, download: `akademi-gelisim-raporu-${new Date().toISOString().slice(0, 10)}.csv` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(file), 1000);
  }

  return <AcademyShell title={t('Ekip gelişimi')} active="team" user={user}>
    <h1>{t('Ekip gelişimi')}</h1>
    <p className={styles.lead}>{t('Kişileri seçip eğitim atayın; ilerlemelerini, sınav sonuçlarını ve geliştirilecek konuları izleyin.')}</p>
    <form className={styles.manage} onSubmit={assign}>
      <label>{t('Mağaza')}<select value={store ?? ''} onChange={event => changeStore(event.target.value)}>
        {stores.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>
      <label>{t('Eğitim')}<select name="course">
        {trackNames.map(track => <option key={track} value={track}>{t('Tüm program')}: {t(tracks[track].name)}</option>)}
        {titles.map(course => <option key={course.id} value={course.id}>{course.id} · {course.title}</option>)}</select></label>
      <label>{t('Son tarih (isteğe bağlı)')}<input name="dueDate" type="date" /></label>
      <button className="button" disabled={busy || !people.length}>{t('Seçilenlere ata ({count})', { count: selected.length })}</button>
    </form>
    {message && <p className={message.error ? styles.error : styles.success} role={message.error ? 'alert' : 'status'}>{t(message.text)}</p>}
    {people.length ? <>
      <h2>{t('Gelişim raporu')} · {storeName}</h2>
      {weakTopics.length > 0 && <p className={styles.notice}><strong>{t('Ekipte en çok zorlanılan konular')}:</strong> {weakTopics.map(topic => `${titleOf(topic.id)} (${t('{count} kişi', { count: topic.count })})`).join(', ')}</p>}
      <div className={styles.tableWrap}><table className={styles.table}>
        <thead><tr>
          <th><input type="checkbox" aria-label={t('Tümünü seç')} checked={selected.length === people.length}
            onChange={event => setSelected(event.target.checked ? people.map(person => person.account) : [])} /></th>
          <th>{t('Kişi')}</th><th>{t('Program ilerlemesi')}</th><th>{t('Atanan eğitimler')}</th><th>{t('Ortalama puan')}</th><th>{t('Geliştirilecek konular')}</th><th>{t('Simülasyon')}</th><th>{t('Son çalışma')}</th><th>XP</th><th>{t('Sertifika')}</th>
        </tr></thead>
        <tbody>{people.map(person => {
          const open = person.assignments.filter(item => !item.done);
          const late = open.filter(item => item.late).length;
          return <tr key={person.account}>
            <td><input type="checkbox" aria-label={person.name} checked={selected.includes(person.account)}
              onChange={event => setSelected(event.target.checked ? [...selected, person.account] : selected.filter(account => account !== person.account))} /></td>
            <td><strong>{person.name}</strong><small>{roleOf(person.role)} · {person.level}</small><small>{person.account}</small></td>
            <td>{person.finished} / {person.total}<div className={styles.bar}><span style={{ width: `${person.total ? Math.round(person.finished / person.total * 100) : 0}%` }} /></div></td>
            <td>{person.assignments.length ? <details><summary>{t('{open} açık, {late} gecikmiş', { open: open.length, late })}</summary>
              <ul>{person.assignments.map(item => <li key={item.courseId} data-late={item.late || undefined}>
                <span>{item.done ? '✓ ' : ''}{titleOf(item.courseId)}{item.dueDate && ` · ${shortDate(item.dueDate)}`}</span>
                {!item.done && <button type="button" disabled={busy} aria-label={`${person.name}, ${titleOf(item.courseId)}: ${t('Kaldır')}`}
                  onClick={() => post({ action: 'unassign', accounts: [person.account], course: item.courseId }, 'Atama kaldırıldı.')}>{t('Kaldır')}</button>}
              </li>)}</ul></details> : '—'}</td>
            <td>{person.average ?? '—'}<small>{t('{count} deneme', { count: person.attempts })}</small></td>
            <td>{person.weak.length ? person.weak.map(id => <small key={id}>{titleOf(id)}</small>) : '—'}</td>
            <td>{person.simulations}</td>
            <td>{person.lastActivity ? activity.format(new Date(person.lastActivity)) : '—'}</td>
            <td>{person.points}</td><td>{person.certificates}</td>
          </tr>;
        })}</tbody>
      </table></div>
      <div className={styles.actions}><button type="button" className={styles.secondary} onClick={download}>{t('Raporu indir (CSV)')}</button>
        <button type="button" className={styles.secondary} onClick={() => window.print()}>{t('Yazdır veya PDF olarak kaydet')}</button></div>
    </> : <p className={styles.notice}>{t('Bu mağazada etkin personel hesabı yok.')}</p>}
  </AcademyShell>;
}
