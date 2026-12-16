import { useRef, useState } from 'react';
import { courseConcepts, courseOrders, courseWords, type Course } from '../lib/academy';
import { Rounds, shuffled, Stars } from './AcademyMissions';
import { useLanguage, useTranslate } from './LanguagePicker';
import styles from './AcademyMissions.module.css';

type Finish = (stars: number) => void;
const isLetter = (char: string) => /[\p{L}\p{N}]/u.test(char);

/** Harf Bulmacası: tap the mixed letters in the right order. Spaces and punctuation are already in place. */
function LetterPuzzle({ concept, finish }: { concept: { term: string; text: string }; finish: Finish }) {
  const t = useTranslate();
  const locale = useLanguage() === 'en' ? 'en' : 'tr';
  const chars = [...concept.term.toLocaleUpperCase(locale)];
  const letters = chars.filter(isLetter);
  const [tiles] = useState(() => {
    let mixed = shuffled(letters);
    for (let attempt = 0; attempt < 20 && mixed.join('') === letters.join(''); attempt++) mixed = shuffled(letters);
    return mixed;
  });
  const [used, setUsed] = useState<number[]>([]);
  const [misses, setMisses] = useState(0);
  const [wrong, setWrong] = useState<number | null>(null);
  const complete = used.length === letters.length;

  function place(tile: number) { setUsed([...used, tile]); setWrong(null); }
  function tap(tile: number) {
    if (tiles[tile] === letters[used.length]) return place(tile);
    setMisses(misses + 1);
    setWrong(tile);
  }
  function hint() {
    setMisses(misses + 1);
    place(tiles.findIndex((letter, tile) => letter === letters[used.length] && !used.includes(tile)));
  }
  let position = 0;
  return <>
    <p className={styles.status}><strong>{t('{count} harf', { count: letters.length })}</strong><span>{t('Hata')}: {misses}</span></p>
    <div className={styles.request}><strong>{t('İpucu')}</strong><p>{concept.text}</p></div>
    <p className={styles.word} role="img" aria-label={t('Kelime: {word}', { word: chars.map(char => !isLetter(char) ? char : position++ < used.length ? char : '_').join(' ') })}>
      {concept.term.split(' ').map((word, index, words) => {
        const start = [...words.slice(0, index).join('').toLocaleUpperCase(locale)].filter(isLetter).length;
        let own = start;
        return <span key={index}>{[...word.toLocaleUpperCase(locale)].map((char, number) => {
          if (!isLetter(char)) return <i key={number}>{char}</i>;
          const open = own++ < used.length;
          return <b key={number} data-open={open || undefined}>{open ? char : ''}</b>;
        })}</span>;
      })}</p>
    {!complete && <div className={styles.letters}>{tiles.map((letter, tile) => <button key={tile} type="button" disabled={used.includes(tile)}
      data-result={wrong === tile ? 'wrong' : undefined} onClick={() => tap(tile)}>{letter}</button>)}</div>}
    <p className={styles.why} role="status" data-wrong={(wrong !== null && !complete) || undefined}>{complete ? `✓ ${t('Kelimeyi buldun: {word}', { word: concept.term })}`
      : wrong !== null ? `✗ ${t('Sıradaki harf bu değil.')}` : t('Harflere doğru sırayla bas.')}</p>
    {complete ? <button type="button" className="button" autoFocus onClick={() => finish(misses <= 1 ? 3 : misses <= 4 ? 2 : 1)}>{t('Sıradaki oyun')}</button>
      : <div className={styles.buttons}><button type="button" onClick={hint}>💡 {t('Harf ipucu')}</button></div>}
  </>;
}

/** Doğru Sıralama: move the steps of a lesson up and down until the order is right. */
function StepOrder({ lesson, finish }: { lesson: { title: string; steps: string[] }; finish: Finish }) {
  const t = useTranslate();
  const [order, setOrder] = useState(() => {
    let mixed = shuffled(lesson.steps);
    for (let attempt = 0; attempt < 20 && mixed.every((step, index) => step === lesson.steps[index]); attempt++) mixed = shuffled(lesson.steps);
    return mixed;
  });
  const [checks, setChecks] = useState(0);
  const [checked, setChecked] = useState(false);
  const [shown, setShown] = useState(false);
  const [moved, setMoved] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const right = order.filter((step, index) => step === lesson.steps[index]).length;
  const complete = checked && right === order.length;

  function move(from: number, by: -1 | 1) {
    const to = from + by;
    const next = [...order];
    [next[from], next[to]] = [next[to], next[from]];
    setOrder(next);
    setChecked(false);
    setMoved(t('{step} Yeni sırası: {count}', { step: order[from], count: to + 1 }));
    // Keeps the keyboard on the moved step.
    requestAnimationFrame(() => {
      const buttons = [...list.current?.children[to]?.querySelectorAll('button') ?? []];
      (buttons[by < 0 ? 0 : 1]?.disabled ? buttons[by < 0 ? 1 : 0] : buttons[by < 0 ? 0 : 1])?.focus();
    });
  }
  return <>
    <p className={styles.status}><strong>{lesson.title}</strong><span>{t('Deneme')}: {checks}</span></p>
    <ol className={styles.sortable} ref={list}>{order.map((step, index) => <li key={step} data-result={checked ? step === lesson.steps[index] ? 'right' : 'wrong' : undefined}>
      <b>{index + 1}</b><span>{step}{checked && <em>{step === lesson.steps[index] ? ` ✓ ${t('Yerinde')}` : ` ✗ ${t('Yeri yanlış')}`}</em>}</span>
      {!complete && <div><button type="button" disabled={index === 0} aria-label={t('Yukarı taşı: {step}', { step })} onClick={() => move(index, -1)}>▲</button>
        <button type="button" disabled={index === order.length - 1} aria-label={t('Aşağı taşı: {step}', { step })} onClick={() => move(index, 1)}>▼</button></div>}</li>)}</ol>
    <p className={styles.why} role="status" data-wrong={(checked && !complete) || undefined}>{complete ? `✓ ${t(shown ? 'Doğru sıra bu.' : 'Bütün adımlar doğru sırada!')}`
      : checked ? t('{right} / {count} adım yerinde. Diğerlerini taşıyıp yeniden kontrol et.', { right, count: order.length })
        : moved || t('▲ ve ▼ ile adımları yukarı aşağı taşı.')}</p>
    {complete ? <button type="button" className="button" autoFocus onClick={() => finish(shown ? 0 : checks === 1 ? 3 : checks <= 3 ? 2 : 1)}>{t('Sonucu gör')}</button>
      : <div className={styles.buttons}><button type="button" className="button" disabled={checked} onClick={() => { setChecks(checks + 1); setChecked(true); }}>{t('Sırayı kontrol et')}</button>
        {checks >= 3 && <button type="button" onClick={() => { setOrder(lesson.steps); setShown(true); setChecked(true); }}>{t('Doğru sırayı göster')}</button>}</div>}
  </>;
}

const games = [
  { icon: '🔎', name: 'Kavram Avı', text: '4 soru: açıklamayı oku, doğru kelimeyi seç.' },
  { icon: '🔤', name: 'Harf Bulmacası', text: 'Karışık harflere doğru sırayla bas, kelimeyi bul.' },
  { icon: '↕️', name: 'Doğru Sıralama', text: 'Adımları yukarı aşağı taşıyıp doğru sıraya diz.' },
];

/** New questions, a new word and a new list each time; the previous word is not repeated when there is another one. */
function draw(course: Course, lastWord?: string) {
  const concepts = courseConcepts(course);
  const words = courseWords(course);
  const other = words.filter(word => word.term !== lastWord);
  return { hunt: shuffled(concepts).slice(0, 4).map(({ term, text }) => ({ term, text, options: shuffled([term, ...shuffled(concepts.filter(item => item.term !== term)).slice(0, 3).map(item => item.term)]) })),
    word: shuffled(other.length ? other : words)[0], order: shuffled(courseOrders(course))[0] };
}

/** The three games of a course, made from its own concepts and steps. */
export default function AcademyGames({ course, best, star, save }: { course: Course; best: number; star: number; save: (stars: number) => Promise<void> }) {
  const t = useTranslate();
  // Drawn on the button press: random content must not differ between server and browser.
  const [drawn, setDrawn] = useState<ReturnType<typeof draw> | null>(null);
  const [results, setResults] = useState<number[]>([]);
  const [error, setError] = useState('');
  const top = useRef<HTMLDivElement>(null);
  const at = results.length;
  const stars = at === games.length ? Math.floor(results.reduce((sum, value) => sum + value, 0) / games.length) : 0;

  function start() {
    setDrawn(draw(course, drawn?.word.term));
    setResults([]);
    setError('');
  }
  async function finish(result: number) {
    const next = [...results, result];
    setResults(next);
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'nearest' }));
    if (next.length < games.length) return;
    try { await save(Math.floor(next.reduce((sum, value) => sum + value, 0) / games.length)); }
    catch { setError('Sonuç kaydedilemedi. Bağlantınızı kontrol edip tekrar oynayın.'); }
  }

  return <div className={styles.missions} ref={top}>
    <ol className={styles.stages}>{games.map((game, index) => <li key={game.name} aria-current={drawn && index === at ? 'step' : undefined} data-done={index < at || undefined}>
      <span aria-hidden="true">{game.icon}</span><div><strong>{t(game.name)}</strong>{!drawn && <small>{t(game.text)}</small>}{index < at && <Stars count={results[index]} />}</div></li>)}</ol>
    {!drawn ? <div className={styles.buttons}><button type="button" className="button" onClick={start}>▶ {t('Oyunlara başla')}</button>{best > 0 && <span>{t('En iyi sonucun')}: <Stars count={best} /></span>}</div>
      : at === games.length ? <div className={styles.result} role="status"><Stars count={stars} />
        <strong>{t(['Olmadı, bir daha dene!', 'Güzel başlangıç!', 'Çok iyi!', 'Mükemmel!'][stars])}</strong>
        <p>{t('+{count} puan', { count: stars * star })} · {t('Yalnızca en iyi sonucun sayılır.')}</p>
        {error && <p className={styles.error} role="alert">{t(error)}</p>}
        <div className={styles.buttons}><button type="button" className="button" onClick={start}>{t('Yeni sorularla tekrar oyna')}</button></div></div>
      : <><p className={styles.question}>{t(games[at].text)}</p>
        {at === 0 ? <Rounds finish={finish} last="Sıradaki oyun" make={() => drawn.hunt.map(({ term, text, options }) => ({
          picture: <div className={styles.request}><p>“{text}”</p></div>, question: t('Bu açıklama hangi kavrama ait?'), options, answer: options.indexOf(term), why: t('Cevap: {word}', { word: term }) }))} />
          : at === 1 ? <LetterPuzzle concept={drawn.word} finish={finish} /> : <StepOrder lesson={drawn.order} finish={finish} />}</>}
  </div>;
}
