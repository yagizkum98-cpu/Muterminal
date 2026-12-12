import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { examRules, tracks, type Course, type CourseProgress, type Exam, type ExamResult } from '../lib/academy';
import { useTranslate } from './LanguagePicker';
import styles from './AcademyExam.module.css';

type Answers = (number | null)[];
const answersKey = (exam: Exam) => `muacademy-exam-${exam.id}`;

/** Reloading the page continues the same exam, so the answers given so far are kept in this tab. */
function savedAnswers(exam: Exam): Answers {
  const empty = exam.questions.map(() => null);
  try {
    const saved = JSON.parse(sessionStorage.getItem(answersKey(exam)) ?? 'null');
    return Array.isArray(saved) && saved.length === empty.length ? saved.map(value => Number.isInteger(value) ? value : null) : empty;
  } catch { return empty; }
}

export default function AcademyExam({ course, pass, entry, start, submit }: {
  course: Course; pass: number; entry: CourseProgress | undefined;
  start: (course: Course) => Promise<Exam>; submit: (course: Course, exam: Exam, answers: Answers) => Promise<ExamResult & { firstPass: boolean }>;
}) {
  const t = useTranslate();
  const [exam, setExam] = useState<Exam | null>(null);
  const [deadline, setDeadline] = useState(0);
  const [left, setLeft] = useState(0);
  const [answers, setAnswers] = useState<Answers>([]);
  const [current, setCurrent] = useState(0);
  const [result, setResult] = useState<(ExamResult & { firstPass: boolean }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const timedOut = useRef<() => void>(() => undefined);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await work(); } catch (problem) { setError(problem instanceof TypeError ? 'Bağlantı kurulamadı. Lütfen tekrar deneyin.' : (problem as Error).message); }
    setBusy(false);
  }
  const begin = () => run(async () => {
    const next = await start(course);
    setResult(null);
    setExam(next);
    setAnswers(savedAnswers(next));
    setCurrent(0);
    setLeft(next.secondsLeft);
    setDeadline(Date.now() + next.secondsLeft * 1000);
  });
  const finish = () => run(async () => {
    if (!exam) return;
    setResult(await submit(course, exam, answers));
    try { sessionStorage.removeItem(answersKey(exam)); } catch { /* Storage is blocked. */ }
  });
  function askFinish() {
    const empty = answers.filter(answer => answer === null).length;
    if (!empty || window.confirm(t('{count} soru boş. Sınavı yine de bitirmek istiyor musunuz?', { count: empty }))) void finish();
  }
  function choose(value: number) {
    const next = answers.map((answer, index) => index === current ? value : answer);
    setAnswers(next);
    try { sessionStorage.setItem(answersKey(exam!), JSON.stringify(next)); } catch { /* Storage is blocked: answers last until the page closes. */ }
  }

  timedOut.current = () => void finish();
  useEffect(() => {
    if (!exam || result) return;
    const timer = setInterval(() => {
      const rest = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setLeft(rest);
      if (!rest) { clearInterval(timer); timedOut.current(); }
    }, 500);
    return () => clearInterval(timer);
  }, [exam, deadline, result]);

  const problem = error && <p className={styles.error} role="alert">{t(error)}</p>;

  if (!exam) return <div>
    <h2>{t('Mini sınav')}</h2>
    <ul className={styles.rules}>
      <li><strong>{examRules.questions}</strong>{t('rastgele soru')}</li><li><strong>{examRules.minutes}</strong>{t('dakika süre')}</li>
      <li><strong>{pass}</strong>{t('geçme puanı')}</li></ul>
    <p>{t('Sorular her sınavda değişir. {count} ve üzeri puanla rozet ve sertifika kazanırsınız. Süre dolunca sınav kendiliğinden biter.', { count: pass })}</p>
    {entry && entry.score > 0 && <p><strong>{t('En iyi puanınız: {count}', { count: entry.score })}</strong></p>}
    <button type="button" className="button" disabled={busy} onClick={begin}>{t(entry?.passed ? 'Tekrar çöz' : 'Sınavı başlat')}</button>
    {problem}
  </div>;

  if (result) return <div className={styles.result} role="status">
    {result.passed && <span className={styles.badge} aria-hidden="true">{course.icon}</span>}
    <p className={styles.score} data-passed={result.passed || undefined}>{result.score}<small> / 100</small></p>
    <h2>{t(result.passed ? result.firstPass ? 'Tebrikler, rozeti kazandınız!' : 'Sınavı geçtiniz!' : result.expired ? 'Süre doldu' : 'Bu kez olmadı')}</h2>
    {!result.passed && <p>{t('Geçmek için en az {count} puan gerekir. Dersleri tekrar okuyup yeni sorularla deneyin.', { count: result.pass })}</p>}
    {result.certificates.length > 1 && <p><strong>{t('Programın tamamını bitirdiniz, program sertifikanız da hazır!')}</strong></p>}
    <div className={styles.actions}>
      {result.certificates.length > 0 && <Link className="button" href={`/academy/${tracks[course.role].slug}/certificates#${result.certificates[0]}`}>{t('Sertifikamı aç')}</Link>}
      <button type="button" className={result.certificates.length ? styles.plain : 'button'} disabled={busy} onClick={begin}>{t('Yeni sorularla çöz')}</button>
      <Link className={styles.plain} href={`/academy/${tracks[course.role].slug}/dashboard`}>{t('Panelime dön')}</Link></div>
    {problem}
    {result.wrong.length > 0 && <div className={styles.review}><h3>{t('Yanlış veya boş sorular')}</h3><ul>{result.wrong.map(({ index, why, correct }) => <li key={index}>
      <strong>{exam.questions[index].prompt}</strong>
      <span data-answer="own">{t('Yanıtınız')}: {answers[index] === null ? t('Boş') : exam.questions[index].options[answers[index]]}</span>
      {correct && <span data-answer="right">{t('Doğru yanıt')}: {correct}</span>}<span>{t('Neden')}: {why}</span></li>)}</ul>
      {!result.passed && <p>{t('Doğru yanıtlar sınavı geçince gösterilir.')}</p>}</div>}
  </div>;

  const question = exam.questions[current];
  const last = current === exam.questions.length - 1;
  return <div>
    <div className={styles.bar}><strong>{t('Soru {step} / {count}', { step: current + 1, count: exam.questions.length })}</strong>
      <span role="timer" data-low={left < 120 || undefined}>⏱ {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span></div>
    <div className={styles.dots}>{exam.questions.map((item, index) => <button key={item.prompt} type="button" aria-current={index === current ? 'step' : undefined}
      data-answered={answers[index] !== null || undefined} aria-label={t('Soru {step} / {count}', { step: index + 1, count: exam.questions.length })} onClick={() => setCurrent(index)}>{index + 1}</button>)}</div>
    <fieldset className={styles.question} key={current}><legend>{question.prompt}</legend>
      {question.options.map((option, value) => <label key={option}><input type="radio" name={`q${current}`} checked={answers[current] === value} onChange={() => choose(value)} />{option}</label>)}</fieldset>
    <div className={styles.actions}>
      <button type="button" className={styles.plain} disabled={current === 0} onClick={() => setCurrent(current - 1)}>{t('Önceki')}</button>
      {!last && <button type="button" className="button" onClick={() => setCurrent(current + 1)}>{t('Sonraki')}</button>}
      <button type="button" className={last ? 'button' : styles.plain} disabled={busy} onClick={askFinish}>{t('Sınavı bitir')}</button>
    </div>
    {problem}
  </div>;
}
