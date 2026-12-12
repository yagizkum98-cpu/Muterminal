import type { GetServerSideProps } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useState, type FormEvent } from 'react';
import { AcademyShell, sendAcademy, type AcademyProps } from '../../../components/Academy';
import { useTranslate } from '../../../components/LanguagePicker';
import styles from '../../../components/Academy.module.css';
import { statusNames, trackNames, tracks, type CourseStatus } from '../../../lib/academy';
import { languageFromCookie } from '../../../lib/language';
import { academySession, academyUser, contentOverview } from '../../../server/academy';

type Props = { overview: Awaited<ReturnType<typeof contentOverview>>; user: NonNullable<AcademyProps['user']>; search: string };

export const getServerSideProps: GetServerSideProps<Props> = async ({ req, res, query }) => {
  res.setHeader('Cache-Control', 'no-store');
  const session = await academySession(req);
  if (!session) return { redirect: { destination: '/?giris=form#admin-giris', permanent: false } };
  const user = academyUser(session);
  if (!user.canEdit) return { redirect: { destination: '/academy', permanent: false } };
  const search = typeof query.certificate === 'string' ? query.certificate.trim().slice(0, 80) : '';
  return { props: { overview: await contentOverview(session, search), user, search, language: languageFromCookie(req.headers.cookie) } };
};

const tabs = { courses: 'Eğitimler', analysis: 'Analiz', certificates: 'Sertifikalar', settings: 'Puan ve sınav ayarları' };
type Tab = keyof typeof tabs;
const shortDate = (value: string) => new Date(value).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' });

export default function AcademyContent({ overview, user, search }: Props) {
  const t = useTranslate();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(router.query.certificate === undefined ? 'courses' : 'certificates');
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const { courses, missed, feedback, certificates, settings } = overview;
  const titleOf = (id: string) => courses.find(course => course.id === id)?.title ?? id;
  const words = filter.trim().toLocaleLowerCase('tr-TR');

  async function post(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setMessage(null);
    try {
      await sendAcademy(body);
      await router.replace(router.asPath, undefined, { scroll: false });
      setMessage({ text: done });
    } catch (problem) { setMessage({ text: (problem as Error).message, error: true }); }
    setBusy(false);
  }
  function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const number = (name: string) => Number(fields.get(name));
    void post({ action: 'settings', pass: number('pass'), points: { lesson: number('lesson'), pass: number('exam'), perfect: number('perfect'), star: number('star') } }, 'Ayarlar kaydedildi.');
  }
  function findCertificate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void router.push({ pathname: '/admin/academy/content', query: { certificate: String(new FormData(event.currentTarget).get('certificate')) } });
  }

  return <AcademyShell title={t('Akademi içerik yönetimi')} active="content" user={user}>
    <h1>{t('Akademi içerik yönetimi')}</h1>
    <p className={styles.lead}>{t('Eğitim, ders, soru ve simülasyonları kod değişikliği olmadan düzenleyin. Kişiler ve atamalar Ekibim sayfasındadır.')}</p>
    <div className={styles.tabs} role="group" aria-label={t('Bölüm seç')}>{(Object.keys(tabs) as Tab[]).map(name =>
      <button key={name} type="button" aria-pressed={tab === name} onClick={() => { setTab(name); setMessage(null); }}>{t(tabs[name])}</button>)}</div>
    {message && <p className={message.error ? styles.error : styles.success} role={message.error ? 'alert' : 'status'}>{t(message.text)}</p>}

    {tab === 'courses' && <>
      <div className={styles.toolbar}>
        <input type="search" value={filter} onChange={event => setFilter(event.target.value)} placeholder={t('Eğitim, ders veya modül ara')} aria-label={t('Eğitim, ders veya modül ara')} />
        {trackNames.map(track => <Link key={track} className={styles.secondary} href={`/admin/academy/content/new?role=${track}`}>+ {t(track === 'personel' ? 'Yeni personel eğitimi' : 'Yeni yönetici eğitimi')}</Link>)}
      </div>
      {trackNames.map(track => <section key={track}><h2>{t(tracks[track].name)}</h2><div className={styles.tableWrap}><table className={styles.table}>
        <thead><tr><th>{t('Eğitim')}</th><th>{t('İçerik')}</th><th>{t('Katılım')}</th><th>{t('Ortalama puan')}</th><th>{t('Değerlendirme')}</th><th>{t('Durum')}</th></tr></thead>
        <tbody>{courses.filter(course => course.role === track && `${course.id} ${course.title} ${course.module}`.toLocaleLowerCase('tr-TR').includes(words)).map(course => <tr key={course.id}>
          <td><Link href={`/admin/academy/content/${course.id}`}><strong>{course.icon} {course.title}</strong></Link><small>{course.id} · {course.module}
            {course.updatedAt && ` · ${t('sürüm {count}', { count: course.revision })}, ${shortDate(course.updatedAt)}`}</small></td>
          <td>{t('{lessons} ders, {steps} simülasyon adımı, {questions} soru', { lessons: course.lessons, steps: course.simulation, questions: course.questions })}
            <small>{course.english ? 'TR + EN' : `TR · ${t('İngilizcesi eksik')}`}</small></td>
          <td>{t('{count} kişi', { count: course.learners })}<small>{t('{count} geçti', { count: course.passed })} · {t('{count} deneme', { count: course.attempts })}</small></td>
          <td>{course.score ?? '—'}</td><td>{course.rating === null ? '—' : `${course.rating} ★`}</td>
          <td><select value={course.status} disabled={busy} aria-label={`${course.title}: ${t('Durum')}`}
            onChange={event => post({ action: 'course-status', id: course.id, revision: course.revision, status: event.target.value }, 'Durum değişti.')}>
            {(Object.keys(statusNames) as CourseStatus[]).map(status => <option key={status} value={status}>{t(statusNames[status])}</option>)}</select></td>
        </tr>)}</tbody></table></div></section>)}
    </>}

    {tab === 'analysis' && <>
      <h2>{t('En çok yanlış yapılan sorular')}</h2>
      {missed.length ? <ul className={styles.list}>{missed.map(item => <li key={`${item.courseId}${item.prompt}`}><div><strong>{item.prompt}</strong><span>{item.courseId} · {titleOf(item.courseId)}</span></div>
        <b>{t('{count} yanlış', { count: item.count })}</b><Link href={`/admin/academy/content/${item.courseId}`}>{t('Düzenle')}</Link></li>)}</ul>
        : <p className={styles.notice}>{t('Son 180 günde yanlış cevap kaydı yok.')}</p>}
      <h2>{t('Katılımcı görüşleri')}</h2>
      {feedback.length ? <ul className={styles.list}>{feedback.map((item, index) => <li key={index}><div><strong>{item.comment || '—'}</strong><span>{item.courseId} · {titleOf(item.courseId)}</span></div>
        <b>{item.rating} ★</b><span>{shortDate(item.date)}</span></li>)}</ul> : <p className={styles.notice}>{t('Henüz görüş yok.')}</p>}
    </>}

    {tab === 'certificates' && <>
      <form className={styles.toolbar} onSubmit={findCertificate}><input name="certificate" type="search" defaultValue={search} placeholder={t('Belge no, kişi veya firma ara')} aria-label={t('Belge no, kişi veya firma ara')} />
        <button>{t('Ara')}</button></form>
      {certificates.length ? <div className={styles.tableWrap}><table className={styles.table}>
        <thead><tr><th>{t('Belge No')}</th><th>{t('Kişi')}</th><th>{t('Sertifika')}</th><th>{t('Tarih')}</th><th>{t('Durum')}</th></tr></thead>
        <tbody>{certificates.map(item => <tr key={item.id}>
          <td><Link href={`/academy/verify/${item.id}`}>{item.id}</Link></td><td><strong>{item.holder}</strong><small>{item.company}</small></td>
          <td>{item.title}<small>{item.subject}{item.score !== null && ` · ${item.score} / 100`}</small></td><td>{shortDate(item.issuedAt)}</td>
          <td><span className={styles.status} data-state={item.revoked ? undefined : 'done'}>{t(item.revoked ? 'İptal edildi' : 'Geçerli')}</span>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => {
              if (item.revoked || confirm(t('{id} numaralı belge iptal edilsin mi?', { id: item.id }))) void post({ action: 'certificate', id: item.id, on: !item.revoked }, item.revoked ? 'Belge yeniden geçerli.' : 'Belge iptal edildi.');
            }}>{t(item.revoked ? 'Geçerli yap' : 'İptal et')}</button></td>
        </tr>)}</tbody></table></div> : <p className={styles.notice}>{t('Sertifika bulunamadı.')}</p>}
    </>}

    {tab === 'settings' && <form className={`${styles.panel} ${styles.form}`} onSubmit={saveSettings}>
      <h2>{t('Puan ve sınav ayarları')}</h2>
      <div className={styles.columns}>
        <label>{t('Sınav geçme puanı (100 üzerinden)')}<select name="pass" defaultValue={settings.pass}>{[50, 60, 70, 80, 90, 100].map(value => <option key={value}>{value}</option>)}</select></label>
        {([['lesson', 'Ders başına XP', settings.points.lesson], ['exam', 'Geçilen sınav için XP', settings.points.pass], ['perfect', 'Tam puan için ek XP', settings.points.perfect], ['star', 'Yıldız başına XP', settings.points.star]] as const).map(([name, label, value]) =>
          <label key={name}>{t(label)}<input name={name} type="number" min={0} max={500} required defaultValue={value} /></label>)}
      </div>
      <p>{t('Yeni geçme puanı bundan sonra başlatılan sınavlarda geçerlidir. XP değişikliği herkesin toplamını yeniden hesaplar.')}</p>
      <button className="button" disabled={busy}>{t('Ayarları kaydet')}</button>
    </form>}
  </AcademyShell>;
}
