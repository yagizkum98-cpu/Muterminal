import Head from 'next/head';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { badges, completion, courseIcon, examRules, isFinished, lessonsDone, levels, missionIds, points, rankOf, sections, trackCourses, tracks,
  type Assignment, type Certificate, type Course, type Exam, type ExamResult, type LeaderRow, type MissionId, type Missions, type Progress, type Section, type Track } from '../lib/academy';
import AcademyExam from './AcademyExam';
import AcademyMissions from './AcademyMissions';
import AcademyStory from './AcademyStory';
import LanguagePicker, { useLanguage, useTranslate } from './LanguagePicker';
import styles from './Academy.module.css';

export type AcademyProps = {
  section: Section; courseId: string | null; courses: Course[];
  user: { name: string; track: Track; canManage: boolean; panel: string } | null;
  data: { progress: Progress; missions: Missions; assignments: Assignment[]; certificates: Certificate[] } | null;
  leaders: LeaderRow[];
};

const storageKey = 'muacademy-progress-v1';
const missionsKey = 'muacademy-missions-v1';
const roleLabels = { both: 'Personel + Yönetici', personel: 'Personel', yonetici: 'Yönetici' } as const;
const trackNames = Object.keys(tracks) as Track[];
const courseHref = (course: Course) => `/academy/courses/${course.id}`;
const minutes = (courses: Course[]) => courses.reduce((sum, course) => sum + course.minutes, 0);

/** Visitors keep their progress in the browser; anything unreadable counts as no progress. */
function storedProgress(courses: Course[]): Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    return Object.fromEntries(courses.flatMap(course => {
      const entry = saved?.[course.id];
      return Array.isArray(entry?.lessons) ? [[course.id, { lessons: entry.lessons.filter(Number.isInteger), passed: entry.passed === true, score: Number(entry.score) || 0 }]] : [];
    }));
  } catch { return {}; }
}
function storedMissions(): Missions {
  try {
    const saved = JSON.parse(localStorage.getItem(missionsKey) ?? '{}');
    return Object.fromEntries(missionIds.map(id => [id, [1, 2, 3].includes(saved?.[id]) ? saved[id] : 0]));
  } catch { return {}; }
}
function store(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage is blocked: progress lasts until the page closes. */ }
}

async function send(body: Record<string, unknown>) {
  const response = await fetch('/api/academy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error ?? 'İşlem tamamlanamadı. Lütfen tekrar deneyin.');
  return result;
}

function Bar({ value }: { value: number }) {
  const t = useTranslate();
  return <div className={styles.bar} role="progressbar" aria-label={t('Eğitim ilerlemesi')} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
    <span style={{ width: `${value}%` }} />
  </div>;
}

function CourseCard({ course, progress, number, assignment }: { course: Course; progress: Progress; number?: number; assignment?: Assignment }) {
  const t = useTranslate();
  const rate = completion([course], progress);
  const finished = isFinished(course, progress);
  return <article className={styles.card} data-done={finished || undefined}>
    <p className={styles.code}>{number ? `${number}. ` : ''}{course.module} · {levels[course.level - 1].name}</p>
    <h3><Link href={courseHref(course)}>{course.title}</Link></h3>
    <p>{course.description}</p>
    <p className={styles.meta}><span>{t(roleLabels[course.role])}</span><span>{t('{count} dk', { count: course.minutes })}</span></p>
    {assignment?.dueDate && !finished && <p className={styles.due}>{t('Son tarih: {date}', { date: assignment.dueDate.split('-').reverse().join('.') })}</p>}
    <Bar value={rate} />
    <p className={styles.meta}><span>{t('{count} ders + mini sınav', { count: course.lessons.length })}</span>
      <span>{finished ? `✓ ${t('Tamamlandı')}` : `%${rate}`}</span></p>
    <span className={styles.cardAction} aria-hidden="true">{t(finished ? 'Tekrar incele' : rate ? 'Devam et' : 'Eğitime başla')} →</span>
  </article>;
}

function CourseGrid({ courses, progress, numbered, assignments }: {
  courses: Course[]; progress: Progress; numbered?: boolean; assignments?: Assignment[];
}) {
  return <div className={styles.grid}>{courses.map((course, index) => <CourseCard key={course.id} course={course} progress={progress}
    number={numbered ? index + 1 : undefined} assignment={assignments?.find(item => item.courseId === course.id)} />)}</div>;
}

/** Points, rank and badges of the learner. */
function Profile({ courses, progress, missions, name }: { courses: Course[]; progress: Progress; missions: Missions; name?: string }) {
  const t = useTranslate();
  const total = points(progress, missions);
  const rank = rankOf(total);
  const list = badges(courses, progress, missions);
  return <section className={styles.profile} aria-label={t('Puan ve rozetler')}>
    <div className={styles.rank}><span aria-hidden="true">🏆</span><div><small>{name ?? t('Misafir')}</small><strong>{t(rank.name)}</strong></div><b>{t('{count} puan', { count: total })}</b></div>
    <div className={styles.bar} aria-hidden="true"><span style={{ width: `${rank.next ? Math.round((total - rank.from) / (rank.next.from - rank.from) * 100) : 100}%` }} /></div>
    <p>{rank.next ? t('{rank} seviyesine {count} puan kaldı.', { rank: t(rank.next.name), count: rank.next.from - total }) : t('En yüksek seviyedesin!')}</p>
    <h2>{t('Rozetler')} · {list.filter(badge => badge.earned).length} / {list.length}</h2>
    <ul className={styles.badges}>{list.map(badge => <li key={badge.id} data-earned={badge.earned || undefined} title={t(badge.text)}>
      <span aria-hidden="true">{badge.icon}</span><strong>{t(badge.name)}</strong><small>{badge.earned ? t('Kazanıldı') : badge.id.startsWith('AK-') ? t('Sınavı geç') : t(badge.text)}</small></li>)}</ul>
  </section>;
}

function Home({ courses, progress, next }: { courses: Course[]; progress: Progress; next: Course }) {
  const t = useTranslate();
  const stats = [
    [courses.length, 'Eğitim programı'], [courses.reduce((sum, course) => sum + course.lessons.length, 0), 'Eğitim dersi'],
    [examRules.questions, 'Soru, her sınavda farklı'], [t('{count} dk', { count: minutes(courses) }), 'Tahmini eğitim süresi'],
  ] as const;
  return <>
    <section className={styles.hero}>
      <div>
        <p className={styles.kicker}>MuAcademy · {t('Öğren • Uygula • Geliş • Uzmanlaş')}</p>
        <h1>{t('Perakendenin geleceğini öğren.')}</h1>
        <p className={styles.lead}>{t('Personel ve yöneticiler için kısa, uygulamalı eğitimler. Ürün kontrolünden yönetici onayına kadar MuTerminal’i adım adım öğrenin.')}</p>
        <div className={styles.actions}>
          <Link className="button" href={courseHref(next)}>{t(completion(courses, progress) ? 'Kaldığın yerden devam et' : 'Eğitime başla')}</Link>
          <Link className={styles.secondary} href="/academy/practice">🎮 {t('Görevlere katıl')}</Link>
          <Link className={styles.secondary} href="/academy/courses">{t('Tüm eğitimler')}</Link>
        </div>
      </div>
      <img src="/muterminal-maskot-mu.webp" width="1100" height="1100" alt="" />
    </section>
    <dl className={styles.stats}>{stats.map(([value, label]) => <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>
    <section aria-labelledby="tracks-title">
      <h2 id="tracks-title">{t('Öğrenme yolunu seç')}</h2>
      <div className={styles.tracks}>{trackNames.map(track => {
        const list = trackCourses(courses, track);
        return <article key={track} className={styles.card}>
          <h3><Link href={tracks[track].href}>{t(tracks[track].name)}</Link></h3>
          <p>{t(tracks[track].text)}</p>
          <p className={styles.meta}><span>{t('{count} eğitim', { count: list.length })}</span><span>{t('{count} dk', { count: minutes(list) })}</span></p>
          <Bar value={completion(list, progress)} />
          <span className={styles.cardAction} aria-hidden="true">{t('Programı aç')} →</span>
        </article>;
      })}</div>
    </section>
    <section aria-labelledby="levels-title">
      <h2 id="levels-title">{t('Eğitim seviyeleri')}</h2>
      <ol className={styles.levels}>{levels.map((level, index) => {
        const count = courses.filter(course => course.level === index + 1).length;
        return <li key={level.name}><small>{t('Seviye {count}', { count: index + 1 })}</small><strong>{level.name}</strong><span>{t(level.text)}</span>
          <em>{count ? t('{count} eğitim', { count }) : t('Yakında')}</em></li>;
      })}</ol>
    </section>
  </>;
}

function Catalogue({ courses, progress }: { courses: Course[]; progress: Progress }) {
  const t = useTranslate();
  const [role, setRole] = useState<Track | 'all'>('all');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const words = search.trim().toLocaleLowerCase('tr-TR');
  const shown = (role === 'all' ? courses : trackCourses(courses, role)).filter(course =>
    [course.title, course.module, course.description].join(' ').toLocaleLowerCase('tr-TR').includes(words)
    && (status === 'all' || (status === 'done') === isFinished(course, progress)));
  return <>
    <h1>{t('Eğitim kataloğu')}</h1>
    <div className={styles.toolbar}>
      <div role="group" aria-label={t('Rol')}>{(['all', ...trackNames] as const).map(option =>
        <button key={option} type="button" aria-pressed={role === option} onClick={() => setRole(option)}>{t(option === 'all' ? 'Tümü' : roleLabels[option])}</button>)}</div>
      <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={t('Eğitim veya modül ara')} aria-label={t('Eğitim veya modül ara')} />
      <select value={status} onChange={event => setStatus(event.target.value)} aria-label={t('Durum')}>
        <option value="all">{t('Tüm durumlar')}</option><option value="open">{t('Tamamlanmayan')}</option><option value="done">{t('Tamamlanan')}</option>
      </select>
    </div>
    {shown.length ? <CourseGrid courses={shown} progress={progress} /> : <p className={styles.notice}>{t('Bu filtreyle eşleşen eğitim bulunamadı.')}</p>}
  </>;
}

function CourseView({ course, progress, signedIn, complete, start, submit }: {
  course: Course; progress: Progress; signedIn: boolean;
  complete: (course: Course, lesson: number) => Promise<void>; start: (course: Course) => Promise<Exam>;
  submit: (course: Course, exam: Exam, answers: (number | null)[]) => Promise<ExamResult>;
}) {
  const t = useTranslate();
  const entry = progress[course.id];
  const [chosen, setChosen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const firstOpen = course.lessons.findIndex((_, index) => !entry?.lessons.includes(index));
  const step = chosen ?? (firstOpen < 0 ? course.lessons.length : firstOpen);
  const lesson = course.lessons[step];

  function open(index: number) { setChosen(index); setError(''); }
  async function finishLesson() {
    setBusy(true);
    setError('');
    try {
      await complete(course, step);
      open(step + 1);
    } catch (problem) { setError(problem instanceof TypeError ? 'Bağlantı kurulamadı. Lütfen tekrar deneyin.' : (problem as Error).message); }
    setBusy(false);
  }

  return <>
    <Link className={styles.back} href="/academy/courses">← {t('Eğitim kataloğu')}</Link>
    <h1>{course.title}</h1>
    <p className={styles.lead}>{course.module} · {t(roleLabels[course.role])} · {t('{count} dk', { count: course.minutes })}</p>
    {lesson && <>
      <AcademyStory frames={course.frames} />
      <section className={styles.about} aria-labelledby="about-title"><h2 id="about-title">{t('MuTerminal’de {module}', { module: course.module })}</h2><p>{course.about}</p></section>
    </>}
    <div className={styles.lesson}>
      <nav className={styles.steps} aria-label={t('Ders içeriği')}>
        {course.lessons.map((item, index) => <button key={item.title} type="button" aria-current={step === index ? 'step' : undefined} onClick={() => open(index)}>
          {entry?.lessons.includes(index) ? '✓ ' : ''}{index + 1}. {item.title}</button>)}
        <button type="button" aria-current={lesson ? undefined : 'step'} onClick={() => open(course.lessons.length)}>{entry?.passed ? '✓ ' : ''}{t('Mini sınav')}</button>
        <Bar value={completion([course], progress)} />
      </nav>
      <article className={styles.panel}>
        {lesson ? <>
          <p className={styles.code}>{t('Ders {step} / {count}', { step: step + 1, count: course.lessons.length })}</p>
          <h2>{lesson.title}</h2>
          <p>{lesson.body}</p>
          <h3>{t('Adım adım')}</h3><ol>{lesson.steps.map(item => <li key={item}>{item}</li>)}</ol>
          <h3>{t('MuTerminal’de nerede?')}</h3><p>{lesson.inApp}</p>
          <h3>{t('Sık yapılan hatalar')}</h3><ul>{lesson.mistakes.map(item => <li key={item}>{item}</li>)}</ul>
          <div className={styles.task}><strong>{t('Uygulama görevi')}</strong><p>{lesson.exercise}</p>
            <small>{t('Örnek eğitim senaryosudur; gerçek sistemde işlem başlatmaz.')}</small></div>
          <button type="button" className="button" disabled={busy} onClick={finishLesson}>{t('Dersi tamamla ve ilerle')}</button>
        </> : !lessonsDone(course, progress) ? <><h2>{t('Mini sınav')}</h2><p>{t('Sınavdan önce tüm dersleri tamamlayın.')}</p></>
          : <AcademyExam course={course} entry={entry} signedIn={signedIn} start={start} submit={submit} />}
        {error && <p className={styles.error} role="alert">{t(error)}</p>}
      </article>
    </div>
  </>;
}

function TrackPage({ track, courses, progress }: { track: Track; courses: Course[]; progress: Progress }) {
  const t = useTranslate();
  const list = trackCourses(courses, track);
  return <>
    <h1>{t(tracks[track].name)}</h1>
    <p className={styles.lead}>{t(tracks[track].text)} {t('{count} eğitim', { count: list.length })}, {t('{count} dk', { count: minutes(list) })}.</p>
    <Bar value={completion(list, progress)} />
    <CourseGrid courses={list} progress={progress} numbered />
  </>;
}

function MyLearning({ courses, progress, missions, assignments, track, name }: {
  courses: Course[]; progress: Progress; missions: Missions; assignments: Assignment[]; track: Track; name?: string;
}) {
  const t = useTranslate();
  const path = trackCourses(courses, track);
  const open = (course: Course) => !isFinished(course, progress);
  const assigned = assignments.flatMap(item => courses.find(course => course.id === item.courseId && open(course)) ?? []);
  const rest = courses.filter(course => !assigned.includes(course));
  const groups = [
    ['Atanan eğitimler', assigned],
    ['Devam edenler', rest.filter(course => open(course) && completion([course], progress) > 0)],
    ['Sıradaki eğitimler', rest.filter(course => open(course) && !completion([course], progress) && path.includes(course))],
    ['Tamamlananlar', courses.filter(course => !open(course))],
  ] as const;
  return <>
    <h1>{t('Eğitimlerim')}</h1>
    <p className={styles.lead}>{t(tracks[track].program)}: {t('{done} / {count} eğitim tamamlandı', { done: path.filter(course => !open(course)).length, count: path.length })}</p>
    <Bar value={completion(path, progress)} />
    <Profile courses={courses} progress={progress} missions={missions} name={name} />
    {groups.map(([title, list]) => list.length > 0 && <section key={title}><h2>{t(title)}</h2>
      <CourseGrid courses={list} progress={progress} assignments={assignments} /></section>)}
  </>;
}

function Exams({ courses, progress }: { courses: Course[]; progress: Progress }) {
  const t = useTranslate();
  return <>
    <h1>{t('Sınavlar')}</h1>
    <p className={styles.lead}>{t('Dersler bitince sınav açılır: her seferinde değişen 10 soru, 20 dakika, geçme puanı 70. Geçene rozet ve sertifika verilir.')}</p>
    <ul className={styles.list}>{courses.map(course => {
      const passed = isFinished(course, progress);
      const ready = lessonsDone(course, progress);
      return <li key={course.id}><div><strong>{course.title}</strong><span>{courseIcon(course)} {course.module}{progress[course.id]?.score ? ` · ${t('En iyi puanınız: {count}', { count: progress[course.id].score })}` : ''}</span></div>
        <span className={styles.status} data-state={passed ? 'done' : ready ? 'ready' : undefined}>{t(passed ? 'Geçtiniz' : ready ? 'Sınava hazır' : 'Önce dersler')}</span>
        <Link href={courseHref(course)}>{t(passed ? 'Tekrar çöz' : ready ? 'Sınava gir' : 'Derslere git')}</Link></li>;
    })}</ul>
  </>;
}

const date = (value: string) => new Date(value).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' });

function Certificates({ certificates, courses, progress, track, signedIn }: {
  certificates: Certificate[]; courses: Course[]; progress: Progress; track: Track; signedIn: boolean;
}) {
  const t = useTranslate();
  const path = trackCourses(courses, track);
  const [opened, setOpened] = useState('');
  // The exam result links to one certificate; otherwise the newest one is open.
  useEffect(() => { setOpened(certificates.find(item => item.id === location.hash.slice(1))?.id ?? certificates[0]?.id ?? ''); }, [certificates]);
  return <>
    <h1>{t('Sertifikalar')}</h1>
    <p className={styles.lead}>{t('Geçtiğiniz her sınav için eğitim sertifikası, programı bitirince ayrıca program sertifikası verilir.')}</p>
    {certificates.map(certificate => {
      const program = Object.hasOwn(tracks, certificate.award) ? tracks[certificate.award as Track] : null;
      const course = courses.find(item => item.id === certificate.award);
      const subject = program ? t(program.program) : `${course?.module ?? ''} · ${course?.title ?? certificate.award}`;
      return <details key={certificate.id} id={certificate.id} className={styles.award} open={certificate.id === opened}
        onToggle={event => { if (event.currentTarget.open) setOpened(certificate.id); else if (opened === certificate.id) setOpened(''); }}>
        <summary><span aria-hidden="true">{course ? courseIcon(course) : '🎓'}</span><strong>{subject}</strong><small>{date(certificate.issuedAt)}</small></summary>
        <article className={styles.certificate}>
          <img src="/muterminal-barcode-mark.svg" width="72" height="49" alt="" />
          <p className={styles.kicker}>MuTerminal Akademi · MuAcademy</p>
          <h2>{t('Başarı Sertifikası')}</h2>
          <p>{t('Bu belge')}</p>
          <p className={styles.holder}>{certificate.holder}</p>
          <p>{t('adına, {program} başarıyla tamamlandığı için düzenlenmiştir.', { program: subject })}</p>
          <p className={styles.holderTitle}>{program?.title ?? `MuTerminal Certified · ${course?.module ?? ''}`}</p>
          <p className={styles.meta}><span>{t('Belge No')}: {certificate.id}</span><span>{t('Tarih')}: {date(certificate.issuedAt)}</span></p>
          <small>{t('MuTerminal uygulama eğitimi başarı belgesidir; resmî veya akredite bir mesleki sertifika değildir.')}</small>
        </article>
        <button type="button" className={styles.secondary} onClick={() => window.print()}>{t('Yazdır veya PDF olarak kaydet')}</button>
      </details>;
    })}
    {!certificates.some(certificate => certificate.award === track) && <section className={styles.panel}>
      <h2>{t(tracks[track].program)}</h2>
      <p>{t(signedIn ? 'Programdaki tüm ders ve sınavları tamamladığınızda adınıza belge düzenlenir.'
        : 'Belge almak için MuTerminal hesabınızla giriş yapıp programı tamamlayın.')}</p>
      <p>{t('{done} / {count} eğitim tamamlandı', { done: path.filter(course => isFinished(course, progress)).length, count: path.length })}</p>
      <Bar value={completion(path, progress)} />
      <div className={styles.actions}><Link className="button" href="/academy/my-learning">{t('Eğitimlerim')}</Link></div>
    </section>}
  </>;
}

function Leaderboard({ leaders, signedIn }: { leaders: LeaderRow[]; signedIn: boolean }) {
  const t = useTranslate();
  // Equal points share the same place.
  const place = (row: LeaderRow) => leaders.findIndex(other => other.points === row.points) + 1;
  return <>
    <h1>{t('Liderlik tablosu')}</h1>
    <p className={styles.lead}>{t('Ders 10, geçilen sınav 50, tam puanlı sınav +25 ve görevlerde her yıldız 10 puan kazandırır. Tabloda yalnızca kendi şubenizdeki ekip görünür.')}</p>
    {leaders.length > 0 ? <ol className={styles.leaders}>{leaders.map((row, index) => <li key={index} data-me={row.me || undefined}>
      <span>{['🥇', '🥈', '🥉'][place(row) - 1] ?? place(row)}</span><div><strong>{row.name}{row.me && ` (${t('Sen')})`}</strong><small>{t(rankOf(row.points).name)} · {t('{count} rozet', { count: row.badges })}</small></div>
      <b>{t('{count} puan', { count: row.points })}</b></li>)}</ol>
      : <p className={styles.notice}>{t(signedIn ? 'Şubenizde henüz puan kazanan yok. İlk siz olun!' : 'Liderlik tablosu şubenizin ekibini gösterir. Katılmak için hesabınızla giriş yapın.')}</p>}
    <div className={styles.actions}><Link className="button" href="/academy/practice">🎮 {t('Görevlere katıl')}</Link><Link className={styles.secondary} href="/academy/exams">{t('Sınavlar')}</Link></div>
  </>;
}

function Practice({ courses, missions, saveMission }: { courses: Course[]; missions: Missions; saveMission: (id: MissionId, stars: number) => Promise<void> }) {
  const t = useTranslate();
  return <>
    <h1>{t('Görevler')}</h1>
    <p className={styles.lead}>{t('Oyna, yıldız topla, puanını yükselt. Görevler oyundur; gerçek ürün veya stok kaydı oluşturmaz.')}</p>
    <AcademyMissions results={missions} save={saveMission} />
    <h2>{t('Mağazada uygula')}</h2>
    <p className={styles.lead}>{t('Derslerdeki uygulama görevlerinin tamamı. Görevleri gerçek ürün veya stok kaydı açmadan, örnek ürünlerle deneyin.')}</p>
    <div className={styles.tracks}>{courses.map(course => <article key={course.id} className={styles.card}>
      <p className={styles.code}>{course.module}</p><h3><Link href={courseHref(course)}>{course.title}</Link></h3>
      <ol className={styles.tasks}>{course.lessons.map(lesson => <li key={lesson.title}><strong>{lesson.title}:</strong> {lesson.exercise}</li>)}</ol>
    </article>)}</div>
  </>;
}

export default function Academy({ section, courseId, courses, user, data, leaders }: AcademyProps) {
  const t = useTranslate();
  const language = useLanguage();
  const [progress, setProgress] = useState<Progress>(data?.progress ?? {});
  const [missions, setMissions] = useState<Missions>(data?.missions ?? {});
  const signedIn = Boolean(user);
  useEffect(() => {
    setProgress(data ? data.progress : storedProgress(courses));
    setMissions(data ? data.missions : storedMissions());
  }, [data, courses]);

  const track = user?.track ?? 'personel';
  const course = courses.find(item => item.id === courseId);
  const next = trackCourses(courses, track).find(item => !isFinished(item, progress)) ?? courses[0];
  const title = course?.title ?? t(sections.find(item => item.id === section)?.label ?? 'Akademi');

  function update(id: string, change: (entry: Progress[string]) => Progress[string]) {
    const updated = { ...progress, [id]: change(progress[id] ?? { lessons: [], passed: false, score: 0 }) };
    setProgress(updated);
    if (!signedIn) store(storageKey, updated);
  }
  async function complete(item: Course, lesson: number) {
    if (signedIn) await send({ action: 'lesson', course: item.id, lesson });
    update(item.id, entry => ({ ...entry, lessons: [...new Set([...entry.lessons, lesson])] }));
  }
  const start = (item: Course): Promise<Exam> => send({ action: 'exam-start', course: item.id });
  async function submit(item: Course, exam: Exam, answers: (number | null)[]): Promise<ExamResult> {
    const result = await send({ action: 'exam-submit', exam: exam.id, answers }) as ExamResult;
    const firstPass = result.passed && !progress[item.id]?.passed;
    update(item.id, entry => ({ ...entry, passed: entry.passed || result.passed, score: Math.max(entry.score, result.score) }));
    return { ...result, firstPass };
  }
  async function saveMission(id: MissionId, stars: number) {
    const updated = { ...missions, [id]: Math.max(missions[id] ?? 0, stars) };
    setMissions(updated);
    if (signedIn) await send({ action: 'mission', mission: id, stars });
    else store(missionsKey, updated);
  }

  const pages: Record<Section, () => ReactNode> = {
    home: () => <Home courses={courses} progress={progress} next={next} />,
    courses: () => course ? <CourseView key={course.id} course={course} progress={progress} signedIn={signedIn} complete={complete} start={start} submit={submit} />
      : <Catalogue courses={courses} progress={progress} />,
    personnel: () => <TrackPage track="personel" courses={courses} progress={progress} />,
    manager: () => <TrackPage track="yonetici" courses={courses} progress={progress} />,
    'my-learning': () => <MyLearning courses={courses} progress={progress} missions={missions} name={user?.name} assignments={data?.assignments ?? []} track={track} />,
    exams: () => <Exams courses={courses} progress={progress} />,
    certificates: () => <Certificates certificates={data?.certificates ?? []} courses={courses} progress={progress} track={track} signedIn={signedIn} />,
    practice: () => <Practice courses={courses} missions={missions} saveMission={saveMission} />,
    leaderboard: () => <Leaderboard leaders={leaders} signedIn={signedIn} />,
  };
  return <div className={styles.page}>
    <Head><title>{`${title} | MuTerminal Akademi`}</title>
      <meta name="description" content={t('MuTerminal Akademi: mağaza personeli ve yöneticiler için kısa dersler, mini sınavlar ve başarı belgeleri.')} />
      <link rel="stylesheet" href="/public.css" /></Head>
    <header className={styles.header}>
      <div className={`wrap ${styles.headerRow}`}>
        <a className="brand" href="/" aria-label={t('MuTerminal ana sayfa')}><img src="/muterminal-barcode-mark.svg" width="56" height="38" alt="" /><span>MuTerminal</span></a>
        <div className={`header-tools ${styles.tools}`}>
          <LanguagePicker />
          {user?.canManage && <a className={styles.secondary} href="/admin/academy">{t('Eğitim yönetimi')}</a>}
          <a className="button" href={user ? user.panel : '/?giris=form#admin-giris'}>{t(user ? 'Panelime dön' : 'Giriş yap')}</a>
        </div>
      </div>
      <nav className={`wrap ${styles.nav}`} aria-label={t('Akademi menüsü')}>{sections.map(item =>
        <Link key={item.id} href={item.href} aria-current={item.id === section ? 'page' : undefined}>{t(item.label)}</Link>)}</nav>
    </header>
    <main className={`wrap ${styles.main}`}>
      {language === 'en' && <p className={styles.notice}>Course content is currently available in Turkish only.</p>}
      {!signedIn && section === 'my-learning' && <p className={styles.notice}>{t('İlerlemeniz şu anda yalnızca bu tarayıcıda tutuluyor. Hesabınızla giriş yaptığınızda kaydedilir ve belge alabilirsiniz.')}</p>}
      {pages[section]()}
    </main>
    <footer className={`site-footer ${styles.footer}`}><div className="wrap site-footer-inner">
      <span>{t('Eğitimler örnek süreçlere dayanır; kurumunuzun prosedürleri ve yetkileri geçerlidir.')}</span>
      <nav aria-label={t('Alt menü')}><a href="/">{t('Ana sayfa')}</a><a href="/kvkk">KVKK</a></nav>
    </div></footer>
  </div>;
}
