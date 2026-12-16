import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { awardCourses, awards, badges, completion, courseHref, examRules, isFinished, learnerLevel, lessonsDone, levels, missionIds, points, practiceLeft, simulationLength, trackNames, tracks,
  type Assignment, type CertificateWithQr, type Course, type Exam, type ExamResult, type LeaderRow, type Missions, type Outline, type Progress, type Settings, type Track } from '../lib/academy';
import type { Language } from '../lib/language';
import type { LearnerData } from '../server/academy';
import AcademyChat from './AcademyChat';
import AcademyCourse from './AcademyCourse';
import AcademyMissions, { Stars } from './AcademyMissions';
import { Bar } from './AcademyParts';
import LanguagePicker, { useLanguage, useTranslate } from './LanguagePicker';
import styles from './Academy.module.css';

export type Section = 'home' | 'dashboard' | 'courses' | 'simulations' | 'exams' | 'certificates' | 'practice' | 'leaderboard' | 'ai';
export type AcademyProps = {
  section: Section; track: Track; language: Language; courses: Outline[]; course: Course | null; step: string | null; settings: Settings;
  user: { name: string; track: Track; learns: boolean; canManage: boolean; canEdit: boolean; panel: string } | null;
  data: LearnerData | null; certificates: CertificateWithQr[]; leaders: LeaderRow[];
};

const nothingPersonal = { favourite: false, note: '', rating: null, comment: '' };
const missionsKey = 'muacademy-missions-v1';
const lockText: Record<Track, string> = { personel: 'Personel hesabıyla açılır', yonetici: 'Yönetici hesabıyla açılır' };
const minutes = (courses: Outline[]) => courses.reduce((sum, course) => sum + course.minutes, 0);
const ofTrack = (courses: Outline[], track: Track) => courses.filter(course => course.role === track);
const shortDate = (value: string) => new Date(value).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' });

function stored(key: string): Record<string, unknown> {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch { return {}; }
}
function store(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage is blocked: progress lasts until the page closes. */ }
}
/** Visitors only play the games; their stars stay in the browser. */
const storedMissions = (): Missions => Object.fromEntries(Object.entries(stored(missionsKey)).flatMap(([id, stars]) =>
  typeof stars === 'number' && [0, 1, 2, 3].includes(stars) && missionIds.some(mission => mission === id) ? [[id, stars]] : []));

export async function sendAcademy(body: Record<string, unknown>) {
  const response = await fetch('/api/academy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error ?? 'İşlem tamamlanamadı. Lütfen tekrar deneyin.');
  return result;
}

function CourseCard({ course, progress, assignment, favourite }: { course: Outline; progress: Progress; assignment?: Assignment; favourite?: boolean }) {
  const t = useTranslate();
  const rate = completion([course], progress);
  const finished = isFinished(course, progress);
  return <article className={styles.card} data-done={finished || undefined} data-locked={course.locked || undefined}>
    <p className={styles.code}>{course.icon} {course.id} · {course.module} · {levels[course.level - 1].name}{favourite && ' · ★'}</p>
    <h3>{course.locked ? course.title : <Link href={courseHref(course.id)}>{course.title}</Link>}</h3>
    <p>{course.description}</p>
    {assignment?.dueDate && !finished && <p className={styles.due}>{t('Son tarih: {date}', { date: assignment.dueDate.split('-').reverse().join('.') })}</p>}
    {!course.locked && <Bar value={rate} />}
    <p className={styles.meta}><span>{t('{count} ders + simülasyon + sınav', { count: course.lessons.length })}</span><span>{t('{count} dk', { count: course.minutes })}</span></p>
    <span className={styles.cardAction} aria-hidden="true">{course.locked ? `🔒 ${t(lockText[course.role])}`
      : `${finished ? `✓ ${t('Tekrar incele')}` : rate ? `%${rate} · ${t('Devam et')}` : t('Eğitime başla')} →`}</span>
  </article>;
}

function CourseGrid({ courses, progress, data }: { courses: Outline[]; progress: Progress; data: LearnerData | null }) {
  return <div className={styles.grid}>{courses.map(course => <CourseCard key={course.id} course={course} progress={progress}
    assignment={data?.assignments.find(item => item.courseId === course.id)} favourite={data?.personal[course.id]?.favourite} />)}</div>;
}

const SignIn = () => <a className="button" href="/?giris=form#admin-giris">{useTranslate()('Giriş yap')}</a>;

function Home({ courses }: { courses: Outline[] }) {
  const t = useTranslate();
  const stats = [
    [courses.length, 'Eğitim programı'], [courses.reduce((sum, course) => sum + course.lessons.length, 0), 'Eğitim dersi'],
    [courses.filter(course => course.simulation > 0).length, 'Etkileşimli simülasyon'], [t('{count} saat', { count: Math.round(minutes(courses) / 60) }), 'Toplam eğitim süresi'],
  ] as const;
  return <>
    <section className={styles.hero}>
      <div>
        <p className={styles.kicker}>MuTerminal Akademi 2.0 · {t('Öğren • Uygula • Geliş • Uzmanlaş')}</p>
        <h1>{t('Perakendenin geleceğini öğren.')}</h1>
        <p className={styles.lead}>{t('Personel ve yöneticiler için iki ayrı akademi: kısa dersler, sesli animasyonlar, simülasyonlar ve sertifikalı sınavlar.')}</p>
        <div className={styles.actions}>
          <Link className="button" href="/academy/personnel">{t('Personel Akademisi')}</Link>
          <Link className={styles.secondary} href="/academy/manager">{t('Yönetici Akademisi')}</Link>
          <Link className={styles.secondary} href="/academy/practice">🎮 {t('Görevlere katıl')}</Link>
        </div>
      </div>
      <img src="/muterminal-maskot-mu.webp" width="1100" height="1100" alt="" />
    </section>
    <dl className={styles.stats}>{stats.map(([value, label]) => <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>
    <section aria-labelledby="tracks-title">
      <h2 id="tracks-title">{t('Öğrenme yolunu seç')}</h2>
      <div className={styles.tracks}>{trackNames.map(track => {
        const list = ofTrack(courses, track);
        return <article key={track} className={styles.card}>
          <h3><Link href={`/academy/${tracks[track].slug}`}>{t(tracks[track].name)}</Link></h3>
          <p>{t(tracks[track].text)}</p>
          <p className={styles.meta}><span>{t('{count} eğitim', { count: list.length })} · {t('{count} ders', { count: list.reduce((sum, course) => sum + course.lessons.length, 0) })}</span><span>{t('{count} saat', { count: Math.round(minutes(list) / 60) })}</span></p>
          <span className={styles.cardAction} aria-hidden="true">{t('Programı aç')} →</span>
        </article>;
      })}</div>
    </section>
    <section aria-labelledby="levels-title">
      <h2 id="levels-title">{t('Öğrenme seviyeleri')}</h2>
      <ol className={styles.levels}>{levels.map((level, index) => <li key={level.name}><small>{t('Seviye {count}', { count: index + 1 })}</small><strong>{level.name}</strong>
        <span>{t(level.text)}</span><em>{t(level.rule)}</em></li>)}</ol>
    </section>
  </>;
}

/** Managers and admins may switch between the two programmes. */
function TrackTabs({ track, section, all }: { track: Track; section: Section; all: Outline[] }) {
  const t = useTranslate();
  if (!trackNames.every(name => all.some(course => course.role === name && (section !== 'dashboard' || !course.locked)))) return null;
  return <nav className={styles.tabs} aria-label={t('Program seç')}>{trackNames.map(name =>
    <Link key={name} href={`/academy/${tracks[name].slug}/${section}`} aria-current={name === track ? 'page' : undefined}>{t(tracks[name].name)}</Link>)}</nav>;
}

function Catalogue({ courses, progress, data, track }: { courses: Outline[]; progress: Progress; data: LearnerData | null; track: Track }) {
  const t = useTranslate();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const words = search.trim().toLocaleLowerCase('tr-TR');
  const locked = courses.some(course => course.locked);
  const shown = courses.filter(course => [course.id, course.title, course.module, course.description, ...course.lessons].join(' ').toLocaleLowerCase('tr-TR').includes(words)
    && (status === 'all' || (status === 'favourite' ? data?.personal[course.id]?.favourite : (status === 'done') === isFinished(course, progress))));
  return <>
    <h1>{t(tracks[track].name)}</h1>
    <p className={styles.lead}>{t(tracks[track].text)} {t('{count} eğitim', { count: courses.length })}, {t('{count} ders', { count: courses.reduce((sum, course) => sum + course.lessons.length, 0) })}, {t('{count} saat', { count: Math.round(minutes(courses) / 60) })}.</p>
    {locked && <div className={styles.notice}><p>{t(track === 'yonetici' ? 'Yönetici eğitimleri yalnızca MuTerminal CORE’da yönetici olarak tanımlanan hesaplara açıktır.' : 'Personel eğitimleri MuTerminal CORE’da tanımlanan personel ve yönetici hesaplarına açıktır.')}</p><SignIn /></div>}
    <div className={styles.toolbar}>
      <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={t('Eğitim, ders veya modül ara')} aria-label={t('Eğitim, ders veya modül ara')} />
      {!locked && <select value={status} onChange={event => setStatus(event.target.value)} aria-label={t('Durum')}>
        <option value="all">{t('Tüm durumlar')}</option><option value="open">{t('Tamamlanmayan')}</option><option value="done">{t('Tamamlanan')}</option>
        {data && <option value="favourite">{t('Favorilerim')}</option>}
      </select>}
    </div>
    {shown.length ? <CourseGrid courses={shown} progress={progress} data={data} /> : <p className={styles.notice}>{t('Bu filtreyle eşleşen eğitim bulunamadı.')}</p>}
  </>;
}

function Dashboard({ all, track, progress, missions, data, settings, name, certificates }: {
  all: Outline[]; track: Track; progress: Progress; missions: Missions; data: LearnerData | null; settings: Settings; name: string; certificates: number;
}) {
  const t = useTranslate();
  const path = ofTrack(all, track).filter(course => !course.locked);
  const open = (course: Outline) => !isFinished(course, progress);
  const assigned = (data?.assignments ?? []).flatMap(item => all.find(course => course.id === item.courseId && !course.locked && open(course)) ?? []);
  const started = path.filter(course => open(course) && completion([course], progress) > 0);
  const next = started[0] ?? assigned[0] ?? path.find(open);
  const level = learnerLevel(all, progress);
  const target = levels[level + 1];
  const list = badges(all.filter(course => !course.locked), progress, missions);
  const failed = [...new Set((data?.exams ?? []).filter(exam => !exam.passed && !progress[exam.courseId]?.passed).map(exam => exam.courseId))];
  const nextLesson = next ? next.lessons.findIndex((_, index) => !progress[next.id]?.lessons.includes(index)) : -1;
  const nextStep = !next ? 'exam' : nextLesson >= 0 ? nextLesson + 1 : practiceLeft(next, progress, missions) ?? 'exam';
  const groups = [
    ['Atanan eğitimler', assigned],
    ['Tekrar etmeniz önerilenler', path.filter(course => failed.includes(course.id))],
    ['Devam edenler', started.filter(course => !assigned.includes(course) && !failed.includes(course.id))],
    ['Favorilerim', path.filter(course => data?.personal[course.id]?.favourite)],
    ['Sıradaki eğitimler', path.filter(course => open(course) && !started.includes(course) && !assigned.includes(course)).slice(0, 3)],
  ] as const;
  const notes = path.filter(course => data?.personal[course.id]?.note);
  const facts = [
    [`%${completion(path, progress)}`, 'Program ilerlemesi'], [`${path.filter(course => !open(course)).length} / ${path.length}`, 'Tamamlanan eğitim'],
    [points(progress, missions, settings.points), 'XP'], [certificates, 'Sertifika'],
  ] as const;
  return <>
    <h1>{t('Merhaba, {name}', { name })}</h1>
    <p className={styles.lead}>{t(tracks[track].program)}</p>
    <div className={styles.board}>
      <section className={styles.next}>
        <p className={styles.kicker}>{t(next && completion([next], progress) ? 'Kaldığın yerden devam et' : 'Sıradaki adım')}</p>
        {next ? <><h2>{next.icon} {next.title}</h2>
          <p>{nextLesson < 0 ? t('Dersler bitti, sınava hazırsın.') : `${t('Ders {step} / {count}', { step: nextLesson + 1, count: next.lessons.length })}: ${next.lessons[nextLesson]}`}</p>
          <Bar value={completion([next], progress)} />
          <div className={styles.actions}><Link className="button" href={courseHref(next.id, nextStep)}>{t(nextStep === 'exam' ? 'Sınava gir' : nextStep === 'games' ? 'Oyunlara git' : nextStep === 'simulation' ? 'Simülasyona git' : 'Derse git')}</Link>
            <Link className={styles.secondary} href="/academy/ai">💬 {t('MU’ya sor')}</Link></div></>
          : <><h2>{t('Programı tamamladınız!')}</h2><div className={styles.actions}><Link className="button" href={`/academy/${tracks[track].slug}/certificates`}>{t('Sertifikalar')}</Link></div></>}
      </section>
      <section className={styles.level} aria-label={t('Öğrenme seviyeniz')}>
        <small>{t('Seviye {count}', { count: level + 1 })} / {levels.length}</small><strong>{levels[level].name}</strong>
        <ol aria-hidden="true">{levels.map((item, index) => <li key={item.name} data-on={index <= level || undefined} />)}</ol>
        <p>{target ? <>{t('Sonraki seviye')}: <b>{target.name}</b><br />{t(target.rule)}</> : t('En yüksek seviyedesin!')}</p>
      </section>
    </div>
    <dl className={styles.stats}>{facts.map(([value, label]) => <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>
    {groups.map(([title, courses]) => courses.length > 0 && <section key={title}><h2>{t(title)}</h2><CourseGrid courses={courses} progress={progress} data={data} /></section>)}
    <section><h2>{t('Rozetler')} · {list.filter(badge => badge.earned).length} / {list.length}</h2>
      <ul className={styles.badges}>{list.map(badge => <li key={badge.id} data-earned={badge.earned || undefined} title={t(badge.text)}>
        <span aria-hidden="true">{badge.icon}</span><strong>{t(badge.name)}</strong><small>{badge.earned ? t('Kazanıldı') : t(badge.text)}</small></li>)}</ul></section>
    {(data?.exams.length ?? 0) > 0 && <section><h2>{t('Sınav geçmişi')}</h2><ul className={styles.list}>{data!.exams.slice(0, 10).map((exam, index) =>
      <li key={index}><div><strong>{all.find(course => course.id === exam.courseId)?.title ?? exam.courseId}</strong><span>{shortDate(exam.date)}</span></div>
        <span className={styles.status} data-state={exam.passed ? 'done' : undefined}>{t(exam.passed ? 'Geçti' : 'Geçemedi')}</span><b>{exam.score} / 100</b></li>)}</ul></section>}
    {notes.length > 0 && <section><h2>{t('Notlarım')}</h2><div className={styles.tracks}>{notes.map(course => <article key={course.id} className={styles.card}>
      <h3><Link href={courseHref(course.id)}>{course.title}</Link></h3><p className={styles.text}>{data!.personal[course.id].note}</p></article>)}</div></section>}
  </>;
}

function Simulations({ courses, missions }: { courses: Outline[]; missions: Missions }) {
  const t = useTranslate();
  return <>
    <h1>{t('Simülasyonlar')}</h1>
    <p className={styles.lead}>{t('Örnek verilerle karar verin, her seçimin sonucunu görün. Simülasyonlar gerçek stok, onay veya karar kaydını değiştirmez.')}</p>
    <div className={styles.grid}>{courses.filter(course => course.simulation > 0).map(course => <article key={course.id} className={styles.card} data-locked={course.locked || undefined}>
      <p className={styles.code}>{course.icon} {course.id} · {course.module}</p>
      <h3>{course.locked ? course.title : <Link href={courseHref(course.id, 'simulation')}>{course.title}</Link>}</h3>
      <p>{course.description}</p>
      <p className={styles.meta}><span>{t('{count} karar adımı', { count: simulationLength(course.simulation) })}</span><Stars count={missions[`sim:${course.id}`] ?? 0} /></p>
      <span className={styles.cardAction} aria-hidden="true">{course.locked ? `🔒 ${t(lockText[course.role])}` : `${t('Simülasyonu aç')} →`}</span>
    </article>)}</div>
  </>;
}

function Exams({ courses, progress, missions, settings }: { courses: Outline[]; progress: Progress; missions: Missions; settings: Settings }) {
  const t = useTranslate();
  return <>
    <h1>{t('Sınavlar')}</h1>
    <p className={styles.lead}>{t('Dersler, oyunlar ve simülasyon bitince sınav açılır: her seferinde değişen {questions} soru, {minutes} dakika, geçme puanı {pass}. Geçene rozet ve sertifika verilir.',
      { questions: examRules.questions, minutes: examRules.minutes, pass: settings.pass })}</p>
    <ul className={styles.list}>{courses.map(course => {
      const passed = isFinished(course, progress);
      const taught = lessonsDone(course, progress);
      const left = taught ? practiceLeft(course, progress, missions) : null;
      const ready = taught && !left;
      return <li key={course.id}><div><strong>{course.title}</strong><span>{course.icon} {course.id} · {course.module}{progress[course.id]?.score ? ` · ${t('En iyi puanınız: {count}', { count: progress[course.id].score })}` : ''}</span></div>
        <span className={styles.status} data-state={passed ? 'done' : ready ? 'ready' : undefined}>{t(course.locked ? 'Kilitli' : passed ? 'Geçtiniz' : ready ? 'Sınava hazır' : left === 'games' ? 'Önce oyunlar' : left ? 'Önce simülasyon' : 'Önce dersler')}</span>
        {course.locked ? <span aria-hidden="true">🔒</span> : <Link href={courseHref(course.id, ready ? 'exam' : left ?? undefined)}>{t(passed ? 'Tekrar çöz' : ready ? 'Sınava gir' : left === 'games' ? 'Oyunlara git' : left ? 'Simülasyona git' : 'Derslere git')}</Link>}</li>;
    })}</ul>
  </>;
}

/** The printed document; the verification page shows it without the QR code. */
export function CertificateCard({ certificate }: { certificate: Omit<CertificateWithQr, 'qr' | 'link'> & Partial<Pick<CertificateWithQr, 'qr' | 'link'>> }) {
  const t = useTranslate();
  const { qr, link } = certificate;
  return <article className={styles.certificate}>
    <img src="/muterminal-barcode-mark.svg" width="72" height="49" alt="" />
    <p className={styles.kicker}>MuTerminal Akademi</p>
    <h2>{t('Başarı Sertifikası')}</h2>
    <p>{t('Bu belge')}</p>
    <p className={styles.holder}>{certificate.holder}</p>
    {certificate.company && <p>{certificate.company}</p>}
    <p>{t('adına, {program} başarıyla tamamlandığı için düzenlenmiştir.', { program: certificate.subject })}</p>
    <p className={styles.holderTitle}>{certificate.title}</p>
    <dl className={styles.facts}>
      <div><dt>{t('Seviye')}</dt><dd>{certificate.level}</dd></div>
      {certificate.score !== null && <div><dt>{t('Sınav puanı')}</dt><dd>{certificate.score} / 100</dd></div>}
      <div><dt>{t('Tarih')}</dt><dd>{shortDate(certificate.issuedAt)}</dd></div>
      <div><dt>{t('Belge No')}</dt><dd>{certificate.id}</dd></div>
    </dl>
    {qr && link && <a className={styles.qr} href={link}><svg viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`} width="132" height="132" role="img" aria-label={t('Sertifikayı doğrula')} shapeRendering="crispEdges">
      <rect x="-2" y="-2" width={qr.size + 4} height={qr.size + 4} fill="#fff" /><path d={qr.path} fill="#12372d" /></svg><small>{t('Belgeyi doğrulamak için okutun')}</small></a>}
    <small>{t('MuTerminal uygulama eğitimi başarı belgesidir; resmî veya akredite bir mesleki sertifika değildir.')}</small>
  </article>;
}

function Certificates({ certificates, all, progress, track, signedIn }: { certificates: CertificateWithQr[]; all: Outline[]; progress: Progress; track: Track; signedIn: boolean }) {
  const t = useTranslate();
  const [opened, setOpened] = useState('');
  // The exam result links to one certificate; otherwise the newest one is open.
  useEffect(() => { setOpened(certificates.find(item => item.id === location.hash.slice(1))?.id ?? certificates[0]?.id ?? ''); }, [certificates]);
  const waiting = Object.keys(awards).filter(award => !certificates.some(certificate => certificate.award === award)
    && (track === 'yonetici' ? award === 'yonetici' || award === 'uzman' : award === 'personel' || award === 'operator'));
  return <>
    <h1>{t('Sertifikalar')}</h1>
    <p className={styles.lead}>{t('Geçtiğiniz her sınav için eğitim sertifikası, programı bitirince ayrıca program sertifikası verilir. QR kodu okutan herkes belgenin geçerli olduğunu görür.')}</p>
    {certificates.map(certificate => <details key={certificate.id} id={certificate.id} className={styles.award} open={certificate.id === opened}
      onToggle={event => { const open = event.currentTarget.open; setOpened(current => open ? certificate.id : current === certificate.id ? '' : current); }}>
      <summary><span aria-hidden="true">{certificate.icon}</span><strong>{certificate.title}</strong><span>{certificate.subject}</span><small>{shortDate(certificate.issuedAt)}</small></summary>
      <CertificateCard certificate={certificate} />
      <div className={styles.actions}><button type="button" className={styles.secondary} onClick={() => window.print()}>{t('Yazdır veya PDF olarak kaydet')}</button>
        <a className={styles.secondary} href={certificate.link}>{t('Doğrulama sayfası')}</a></div>
    </details>)}
    {!signedIn && <div className={styles.notice}><p>{t('Belge almak için MuTerminal hesabınızla giriş yapıp programı tamamlayın.')}</p><SignIn /></div>}
    {waiting.length > 0 && <><h2>{t('Program sertifikaları')}</h2>
      <div className={styles.tracks}>{waiting.map(award => {
        const list = awardCourses(award, all);
        const locked = list.some(course => course.locked);
        return <article key={award} className={styles.card}><p className={styles.code}>{awards[award].icon} {t(awards[award].program)}</p><h3>{awards[award].title}</h3>
          <p>{list.length > 8 ? t('{count} eğitim', { count: list.length }) : list.map(course => course.id).join(', ')}</p>
          {!locked && <><Bar value={completion(list, progress)} /><p className={styles.meta}><span>{t('{done} / {count} eğitim tamamlandı', { done: list.filter(course => isFinished(course, progress)).length, count: list.length })}</span></p></>}</article>;
      })}</div></>}
    <div className={styles.actions}><Link className={styles.secondary} href="/academy/verify">{t('Sertifika doğrula')}</Link></div>
  </>;
}

function Leaderboard({ leaders, signedIn, settings }: { leaders: LeaderRow[]; signedIn: boolean; settings: Settings }) {
  const t = useTranslate();
  // Equal points share the same place.
  const place = (row: LeaderRow) => leaders.findIndex(other => other.points === row.points) + 1;
  return <>
    <h1>{t('Liderlik tablosu')}</h1>
    <p className={styles.lead}>{t('Ders {lesson}, geçilen sınav {pass}, tam puanlı sınav +{perfect}, görev ve simülasyonlarda her yıldız {star} XP kazandırır. Tabloda yalnızca kendi şubenizdeki ekip görünür.', settings.points)}</p>
    {leaders.length > 0 ? <ol className={styles.leaders}>{leaders.map((row, index) => <li key={index} data-me={row.me || undefined}>
      <span>{['🥇', '🥈', '🥉'][place(row) - 1] ?? place(row)}</span><div><strong>{row.name}{row.me && ` (${t('Sen')})`}</strong><small>{row.level} · {t('{count} rozet', { count: row.badges })}</small></div>
      <b>{row.points} XP</b></li>)}</ol>
      : <p className={styles.notice}>{t(signedIn ? 'Şubenizde henüz puan kazanan yok. İlk siz olun!' : 'Liderlik tablosu şubenizin ekibini gösterir. Katılmak için hesabınızla giriş yapın.')}</p>}
    <div className={styles.actions}><Link className="button" href="/academy/practice">🎮 {t('Görevlere katıl')}</Link></div>
  </>;
}

/** Type a certificate number, for papers whose QR code cannot be scanned. */
export function VerifyForm({ number = '' }: { number?: string }) {
  const t = useTranslate();
  const router = useRouter();
  return <form className={styles.toolbar} onSubmit={(event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get('number')).trim();
    if (value) void router.push(`/academy/verify/${encodeURIComponent(value)}`);
  }}><input name="number" defaultValue={number} maxLength={40} required placeholder="MU-ACA-XXXXXXXX" aria-label={t('Belge No')} autoCapitalize="characters" /><button>{t('Doğrula')}</button></form>;
}

/** Header, menu and footer of every academy page. */
export function AcademyShell({ title, active, user, children }: { title: string; active: string; user: AcademyProps['user']; children: ReactNode }) {
  const t = useTranslate();
  const base = user ? `/academy/${tracks[user.track].slug}` : '/academy/personnel';
  const menu = user && !user.learns ? [
    ['team', '/admin/academy', 'Ekibim'], ['practice', '/academy/practice', 'Görevler'], ['leaderboard', '/academy/leaderboard', 'Liderlik'], ['verify', '/academy/verify', 'Sertifika doğrula'],
  ] : user ? [
    ['dashboard', `${base}/dashboard`, 'Panelim'], ['courses', `${base}/courses`, 'Eğitimler'], ['simulations', `${base}/simulations`, 'Simülasyonlar'], ['exams', `${base}/exams`, 'Sınavlar'],
    ['certificates', `${base}/certificates`, 'Sertifikalar'], ['practice', '/academy/practice', 'Görevler'], ['leaderboard', '/academy/leaderboard', 'Liderlik'], ['ai', '/academy/ai', 'MU Öğretmen'],
    ...(user.canManage ? [['team', '/admin/academy', 'Ekibim']] : []), ...(user.canEdit ? [['content', '/admin/academy/content', 'İçerik']] : []),
  ] : [
    ['home', '/academy', 'Akademi'], ['courses', '/academy/personnel', 'Personel'], ['manager', '/academy/manager', 'Yönetici'], ['simulations', `${base}/simulations`, 'Simülasyonlar'],
    ['exams', `${base}/exams`, 'Sınavlar'], ['practice', '/academy/practice', 'Görevler'], ['ai', '/academy/ai', 'MU Öğretmen'], ['verify', '/academy/verify', 'Sertifika doğrula'],
  ];
  return <div className={styles.page}>
    <Head><title>{`${title} | MuTerminal Akademi`}</title>
      <meta name="description" content={t('MuTerminal Akademi: mağaza personeli ve yöneticiler için kısa dersler, simülasyonlar, sınavlar ve sertifikalar.')} />
      <link rel="stylesheet" href="/public.css" /></Head>
    <header className={styles.header}>
      <div className={`wrap ${styles.headerRow}`}>
        <a className="brand" href="/" aria-label={t('MuTerminal ana sayfa')}><img src="/muterminal-barcode-mark.svg" width="56" height="38" alt="" /><span>MuTerminal</span></a>
        <div className="header-tools"><LanguagePicker /><a className="button" href={user ? user.panel : '/?giris=form#admin-giris'}>{t(user ? 'Panelime dön' : 'Giriş yap')}</a></div>
      </div>
      <nav className={`wrap ${styles.nav}`} aria-label={t('Akademi menüsü')}>{menu.map(([id, href, label]) =>
        <Link key={id} href={href} aria-current={id === active ? 'page' : undefined}>{t(label)}</Link>)}</nav>
    </header>
    <main className={`wrap ${styles.main}`}>{children}</main>
    <footer className={`site-footer ${styles.footer}`}><div className="wrap site-footer-inner">
      <span>{t('Eğitimler örnek süreçlere dayanır; kurumunuzun prosedürleri ve yetkileri geçerlidir.')}</span>
      <nav aria-label={t('Alt menü')}><a href="/">{t('Ana sayfa')}</a><Link href="/academy/verify">{t('Sertifika doğrula')}</Link><a href="/kvkk">KVKK</a></nav>
    </div></footer>
  </div>;
}

export default function Academy({ section, track, language: served, courses: all, course, step, settings, user, data, certificates, leaders }: AcademyProps) {
  const t = useTranslate();
  const language = useLanguage();
  const router = useRouter();
  const [progress, setProgress] = useState<Progress>(data?.progress ?? {});
  const [missions, setMissions] = useState<Missions>(data?.missions ?? {});
  const [personal, setPersonal] = useState(data?.personal ?? {});
  const signedIn = Boolean(user);
  useEffect(() => {
    setProgress(data?.progress ?? {});
    setMissions(data ? data.missions : storedMissions());
    setPersonal(data?.personal ?? {});
  }, [data]);
  // The course texts come from the server, so a new language needs a new answer.
  useEffect(() => { if (language !== served) void router.replace(router.asPath, undefined, { scroll: false }); }, [language, served]);

  const courses = all.filter(item => item.role === track);
  const learner = data && { ...data, personal };
  const names: Record<Section, string> = { home: 'Akademi', dashboard: 'Panelim', courses: tracks[track].name, simulations: 'Simülasyonlar', exams: 'Sınavlar', certificates: 'Sertifikalar',
    practice: 'Görevler', leaderboard: 'Liderlik', ai: 'MU Öğretmen' };

  function update(id: string, change: (entry: Progress[string]) => Progress[string]) {
    setProgress({ ...progress, [id]: change(progress[id] ?? { lessons: [], passed: false, score: 0 }) });
  }
  async function complete(item: Course, lesson: number) {
    await sendAcademy({ action: 'lesson', course: item.id, lesson });
    update(item.id, entry => ({ ...entry, lessons: [...new Set([...entry.lessons, lesson])] }));
  }
  const start = (item: Course): Promise<Exam> => sendAcademy({ action: 'exam-start', course: item.id });
  async function submit(item: Course, exam: Exam, answers: (number | null)[]) {
    const result = await sendAcademy({ action: 'exam-submit', exam: exam.id, answers }) as ExamResult;
    const firstPass = result.passed && !progress[item.id]?.passed;
    update(item.id, entry => ({ ...entry, passed: entry.passed || result.passed, score: Math.max(entry.score, result.score) }));
    return { ...result, firstPass };
  }
  async function saveMission(id: string, stars: number) {
    const updated = { ...missions, [id]: Math.max(missions[id] ?? 0, stars) };
    // Only a saved result counts: the games of a course open its exam.
    if (signedIn) await sendAcademy({ action: 'mission', mission: id, stars });
    else store(missionsKey, updated);
    setMissions(updated);
  }
  async function savePersonal(id: string, action: string, values: Partial<LearnerData['personal'][string]>, extra: Record<string, unknown>) {
    await sendAcademy({ action, course: id, ...extra });
    setPersonal({ ...personal, [id]: { ...(personal[id] ?? nothingPersonal), ...values } });
  }

  const pages: Record<Section, () => ReactNode> = {
    home: () => <Home courses={all} />,
    dashboard: () => <Dashboard all={all} track={track} progress={progress} missions={missions} data={learner} settings={settings} name={user?.name ?? ''} certificates={certificates.length} />,
    courses: () => course ? <AcademyCourse key={course.id} course={course} step={step} progress={progress} missions={missions} personal={personal[course.id]} settings={settings}
      complete={complete} start={start} submit={submit} saveMission={saveMission} favourite={on => savePersonal(course.id, 'favourite', { favourite: on }, { on })}
      note={note => savePersonal(course.id, 'note', { note }, { note })} feedback={(rating, comment) => savePersonal(course.id, 'feedback', { rating, comment }, { rating, comment })} />
      : <Catalogue key={track} courses={courses} progress={progress} data={learner} track={track} />,
    simulations: () => <Simulations courses={courses} missions={missions} />,
    exams: () => <Exams courses={courses} progress={progress} missions={missions} settings={settings} />,
    certificates: () => <Certificates certificates={certificates} all={all} progress={progress} track={track} signedIn={signedIn} />,
    practice: () => <><h1>{t('Görevler')}</h1>
      <p className={styles.lead}>{t('Oyna, yıldız topla, puanını yükselt. Görevler oyundur; gerçek ürün veya stok kaydı oluşturmaz.')}</p>
      <AcademyMissions results={missions} star={settings.points.star} save={saveMission} /></>,
    leaderboard: () => <Leaderboard leaders={leaders} signedIn={signedIn} settings={settings} />,
    ai: () => user ? <AcademyChat track={track} /> : <><h1>{t('MU Öğretmen')}</h1><div className={styles.notice}><p>{t('MU, derslerle ilgili sorularınızı yanıtlar. Sormak için MuTerminal CORE hesabınızla giriş yapın.')}</p><SignIn /></div></>,
  };
  const tabbed = !course && ['dashboard', 'courses', 'simulations', 'exams', 'certificates'].includes(section);
  return <AcademyShell title={course?.title ?? t(names[section])} user={user} active={!user && section === 'courses' && track === 'yonetici' ? 'manager' : section}>
    {tabbed && <TrackTabs track={track} section={section} all={all} />}
    {pages[section]()}
  </AcademyShell>;
}
