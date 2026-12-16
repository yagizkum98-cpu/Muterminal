import Link from 'next/link';
import { useRouter } from 'next/router';
import { useRef, useState } from 'react';
import { completion, courseHref, hasGames, levels, lessonsDone, practiceLeft, tracks, type Course, type Exam, type ExamResult, type Frame, type Lesson, type Missions, type Personal, type Progress, type Settings } from '../lib/academy';
import styles from './Academy.module.css';
import AcademyExam from './AcademyExam';
import AcademyGames from './AcademyGames';
import AcademySimulation from './AcademySimulation';
import AcademyStory, { LinkedVideo } from './AcademyStory';
import { useTranslate } from './LanguagePicker';
import { Bar } from './AcademyParts';

type Step = number | 'games' | 'simulation' | 'exam';

/** The film of a lesson is made from its own text, with the pictures of the course. */
function lessonFilm(lesson: Lesson, course: Course, index: number, t: (text: string) => string): Frame[] {
  const scene = (offset: number) => course.frames[(index + offset) % course.frames.length].scene;
  return [
    { scene: scene(0), title: lesson.title, text: lesson.body },
    { scene: scene(1), title: t('Adım adım'), text: lesson.steps.join(' ') },
    { scene: 'info', title: t('Sık yapılan hatalar'), text: lesson.mistakes.join(' ') },
    { scene: scene(2), title: t('Örnek olay'), text: lesson.story },
    { scene: scene(3), title: t('Ders özeti'), text: lesson.summary },
  ];
}

/** Two quick questions about the concepts of the lesson; nothing is saved. */
function QuickCheck({ course, index }: { course: Course; index: number }) {
  const t = useTranslate();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const terms = [...new Set(course.lessons.flatMap(lesson => lesson.concepts.map(concept => concept.term)))];
  return <div className={styles.check}><h3>{t('Kendini dene')}</h3>{course.lessons[index].concepts.map(({ term, text }) => {
    const others = terms.filter(other => other !== term);
    const start = (terms.indexOf(term) * 3 + index) % Math.max(1, others.length);
    const options = [...new Set([term, others[start], others[(start + 1) % others.length]])].filter(Boolean).sort((a, b) => a.localeCompare(b, 'tr'));
    const own = answers[term];
    return <fieldset key={term}><legend>{t('Bu açıklama hangi kavrama ait?')} “{text}”</legend>
      <div>{options.map(option => <button key={option} type="button" aria-pressed={own === option} data-result={own === option ? option === term ? 'right' : 'wrong' : undefined}
        onClick={() => setAnswers({ ...answers, [term]: option })}>{option}</button>)}</div>
      <p role="status">{own && (own === term ? `✓ ${t('Doğru.')}` : `✗ ${t('Olmadı, bir daha dene!')}`)}</p></fieldset>;
  })}</div>;
}

function Notes({ value, save }: { value: string; save: (note: string) => Promise<void> }) {
  const t = useTranslate();
  const [text, setText] = useState(value);
  const [message, setMessage] = useState('');
  return <form className={styles.panel} onSubmit={async event => {
    event.preventDefault();
    try { await save(text); setMessage('Not kaydedildi.'); } catch (problem) { setMessage((problem as Error).message); }
  }}>
    <h2>{t('Notlarım')}</h2>
    <textarea value={text} maxLength={4000} rows={4} aria-label={t('Notlarım')} placeholder={t('Bu eğitimle ilgili notunuzu yazın. Yalnızca siz görürsünüz.')} onChange={event => { setText(event.target.value); setMessage(''); }} />
    <div className={styles.actions}><button className={styles.secondary}>{t('Notu kaydet')}</button><span role="status">{t(message)}</span></div>
  </form>;
}

function Feedback({ own, save }: { own?: Personal[string]; save: (rating: number, comment: string) => Promise<void> }) {
  const t = useTranslate();
  const [rating, setRating] = useState(own?.rating ?? 0);
  const [comment, setComment] = useState(own?.comment ?? '');
  const [message, setMessage] = useState('');
  return <form className={styles.panel} onSubmit={async event => {
    event.preventDefault();
    if (!rating) return setMessage('1–5 arasında bir puan seçin.');
    try { await save(rating, comment); setMessage('Teşekkürler, görüşünüz iletildi.'); } catch (problem) { setMessage((problem as Error).message); }
  }}>
    <h2>{t('Eğitimi değerlendir')}</h2>
    <div className={styles.rating} role="group" aria-label={t('Puan')}>{[1, 2, 3, 4, 5].map(value => <button key={value} type="button" aria-pressed={rating === value} data-on={value <= rating || undefined}
      aria-label={t('{count} / 5', { count: value })} onClick={() => { setRating(value); setMessage(''); }}>★</button>)}</div>
    <textarea value={comment} maxLength={1000} rows={3} aria-label={t('Görüşünüz (isteğe bağlı)')} placeholder={t('Görüşünüz (isteğe bağlı)')} onChange={event => { setComment(event.target.value); setMessage(''); }} />
    <div className={styles.actions}><button className={styles.secondary}>{t('Gönder')}</button><span role="status">{t(message)}</span></div>
  </form>;
}

export default function AcademyCourse({ course, step: opened, progress, missions, personal, settings, complete, start, submit, saveMission, favourite, note, feedback }: {
  course: Course; step: string | null; progress: Progress; missions: Missions; personal?: Personal[string]; settings: Settings;
  complete: (course: Course, lesson: number) => Promise<void>; start: (course: Course) => Promise<Exam>;
  submit: (course: Course, exam: Exam, answers: (number | null)[]) => Promise<ExamResult & { firstPass: boolean }>;
  saveMission: (id: string, stars: number) => Promise<void>; favourite: (on: boolean) => Promise<void>; note: (text: string) => Promise<void>; feedback: (rating: number, comment: string) => Promise<void>;
}) {
  const t = useTranslate();
  const router = useRouter();
  const top = useRef<HTMLDivElement>(null);
  const entry = progress[course.id];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const firstOpen = course.lessons.findIndex((_, index) => !entry?.lessons.includes(index));
  const preview = course.status !== 'published';
  const games = hasGames(course);
  const left = practiceLeft({ id: course.id, games, simulation: course.simulation.length }, progress, missions);
  // Without a step in the address the course opens where the learner left off; saving a result must not move the page.
  const [step, setStep] = useState<Step>(() => opened === 'games' || opened === 'simulation' || opened === 'exam' ? opened : opened !== null ? Number(opened) - 1
    : firstOpen >= 0 ? firstOpen : left ?? 'exam');
  const lesson = typeof step === 'number' ? course.lessons[step] : null;
  const afterGames = course.simulation.length ? 'simulation' : 'exam';

  function open(next: Step) {
    setStep(next);
    setError('');
    // Keeps the address in step, so a reload or a shared link opens the same part.
    void router.replace(courseHref(course.id, typeof next === 'number' ? next + 1 : next), undefined, { shallow: true, scroll: false });
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' }));
  }
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await work(); } catch (problem) { setError(problem instanceof TypeError ? 'Bağlantı kurulamadı. Lütfen tekrar deneyin.' : (problem as Error).message); }
    setBusy(false);
  }
  const finishLesson = (index: number) => run(async () => {
    await complete(course, index);
    open(index + 1 < course.lessons.length ? index + 1 : games ? 'games' : afterGames);
  });

  return <>
    <Link className={styles.back} href={`/academy/${tracks[course.role].slug}/courses`}>← {t('Eğitim kataloğu')}</Link>
    <div className={styles.courseHead}><span aria-hidden="true">{course.icon}</span><div><h1>{course.title}</h1>
      <p>{course.id} · {course.module} · {t(tracks[course.role].name)} · {levels[course.level - 1].name} · {t('{count} dk', { count: course.minutes })}</p></div>
      {!preview && <button type="button" className={styles.secondary} disabled={busy} aria-pressed={personal?.favourite ?? false} onClick={() => run(() => favourite(!personal?.favourite))}>
        {personal?.favourite ? `★ ${t('Favorilerimde')}` : `☆ ${t('Favorilere ekle')}`}</button>}</div>
    {preview && <p className={styles.notice}>{t('Önizleme: bu eğitim yayında değil, yalnızca içerik yöneticileri görür.')}</p>}
    {course.note && <p className={styles.notice}><strong>{t('Demo')}:</strong> {course.note}</p>}
    {step === 0 && <>
      <AcademyStory key={course.id} frames={course.frames} label={t('Eğitim tanıtımı')} autoPlay />
      {course.video && <LinkedVideo link={course.video} title={course.title} />}
      <section className={styles.intro}>
        <div><h2>{t('Bu eğitim neyi anlatıyor?')}</h2><p>{course.about}</p></div>
        <div><h2>{t('Neden önemli?')}</h2><p>{course.why}</p></div>
        <div><h2>{t('Eğitim sonunda')}</h2><ul>{course.goals.map(goal => <li key={goal}>{goal}</li>)}</ul></div>
      </section>
    </>}
    <div className={styles.lesson} ref={top}>
      <nav className={styles.steps} aria-label={t('Ders içeriği')}>
        {course.lessons.map((item, index) => <button key={index} type="button" aria-current={step === index ? 'step' : undefined} onClick={() => open(index)}>
          {entry?.lessons.includes(index) ? '✓ ' : ''}{index + 1}. {item.title}</button>)}
        {games && <button type="button" aria-current={step === 'games' ? 'step' : undefined} onClick={() => open('games')}>
          {missions[`game:${course.id}`] !== undefined ? '✓ ' : ''}{t('Oyunlar')}</button>}
        {course.simulation.length > 0 && <button type="button" aria-current={step === 'simulation' ? 'step' : undefined} onClick={() => open('simulation')}>
          {missions[`sim:${course.id}`] !== undefined ? '✓ ' : ''}{t('Simülasyon')}</button>}
        <button type="button" aria-current={step === 'exam' ? 'step' : undefined} onClick={() => open('exam')}>{entry?.passed ? '✓ ' : ''}{t('Sınav')}</button>
        <Bar value={completion([course], progress)} />
        <Link href="/academy/ai">💬 {t('Anlamadığını MU’ya sor')}</Link>
      </nav>
      <article className={styles.panel}>
        {lesson && typeof step === 'number' ? <>
          <p className={styles.code}>{t('Ders {step} / {count}', { step: step + 1, count: course.lessons.length })}</p>
          <h2>{lesson.title}</h2>
          <AcademyStory key={`film-${step}`} frames={lessonFilm(lesson, course, step, t)} label={t('Video ders')} />
          {lesson.video && <LinkedVideo key={lesson.video} link={lesson.video} title={lesson.title} />}
          <h3>{t('Konu anlatımı')}</h3><p className={styles.text}>{lesson.body}</p>
          <h3>{t('Kavramlar')}</h3><dl className={styles.concepts}>{lesson.concepts.map(concept => <div key={concept.term}><dt>{concept.term}</dt><dd>{concept.text}</dd></div>)}</dl>
          <h3>{t('Adım adım')}</h3><ol>{lesson.steps.map(item => <li key={item}>{item}</li>)}</ol>
          <h3>{t('MuTerminal’de nerede?')}</h3><p>{lesson.inApp}</p>
          <div className={styles.practice}>
            <div data-kind="right"><h3>✓ {t('Doğru uygulama')}</h3><p>{lesson.summary}</p></div>
            <div data-kind="wrong"><h3>✗ {t('Yanlış uygulama ve sonucu')}</h3><ul>{lesson.mistakes.map(item => <li key={item}>{item}</li>)}</ul></div>
          </div>
          <h3>{t('Örnek olay')}</h3><blockquote className={styles.story}>{lesson.story}</blockquote>
          <div className={styles.task}><strong>{t('Uygulama görevi')}</strong><p>{lesson.exercise}</p>
            <small>{t('Örnek eğitim senaryosudur; gerçek sistemde işlem başlatmaz.')}</small></div>
          <QuickCheck key={`check-${step}`} course={course} index={step} />
          {!preview && <button type="button" className="button" disabled={busy} onClick={() => finishLesson(step)}>{t('Dersi tamamla ve ilerle')}</button>}
        </> : step === 'games' ? <>
          <p className={styles.code}>{t('Oyunlar')}</p><h2>{t('Oynayarak pekiştir')}</h2>
          {!preview && left === 'games' && <p className={styles.notice}>{t('Zorunlu: sınav, üç oyunu bir kez bitirince açılır. Yıldız sayısı sınavı etkilemez.')}</p>}
          <AcademyGames course={course} best={missions[`game:${course.id}`] ?? 0} star={settings.points.star} save={stars => preview ? Promise.resolve() : saveMission(`game:${course.id}`, stars)} />
          <div className={styles.actions}><button type="button" className={styles.secondary} onClick={() => open(afterGames)}>{t(afterGames === 'exam' ? 'Sınava geç' : 'Simülasyona geç')} →</button></div>
        </> : step === 'simulation' ? <>
          <p className={styles.code}>{t('Simülasyon')}</p><h2>{t('Karar sende')}</h2>
          {!preview && !entry?.passed && missions[`sim:${course.id}`] === undefined && <p className={styles.notice}>{t('Zorunlu: sınav, bütün senaryoları cevaplayınca açılır. Her denemede farklı senaryolar gelir, şıkların yeri değişir.')}</p>}
          <AcademySimulation cases={course.simulation} star={settings.points.star} save={stars => preview ? Promise.resolve() : saveMission(`sim:${course.id}`, stars)} />
          <div className={styles.actions}><button type="button" className={styles.secondary} onClick={() => open('exam')}>{t('Sınava geç')} →</button></div>
        </> : preview ? <p>{t('Sınav yalnızca yayındaki eğitimlerde açılır.')}</p>
          : !lessonsDone(course, progress) ? <><h2>{t('Sınav')}</h2><p>{t('Sınavdan önce tüm dersleri tamamlayın.')}</p>
            <button type="button" className="button" onClick={() => open(Math.max(0, firstOpen))}>{t('Sıradaki dersi aç')}</button></>
            : left ? <><h2>{t('Sınav')}</h2><p>{t(left === 'games' ? 'Sınavdan önce oyunları tamamlayın.' : 'Sınavdan önce simülasyonu tamamlayın.')}</p>
              <button type="button" className="button" onClick={() => open(left)}>{t(left === 'games' ? 'Oyunlara git' : 'Simülasyona git')}</button></>
            : <AcademyExam course={course} pass={settings.pass} entry={entry} start={start} submit={submit} />}
        {error && <p className={styles.error} role="alert">{t(error)}</p>}
      </article>
    </div>
    {!preview && <div className={styles.extras}><Notes value={personal?.note ?? ''} save={note} /><Feedback own={personal} save={feedback} /></div>}
  </>;
}
