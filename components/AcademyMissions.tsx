import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { MissionId, Missions } from '../lib/academy';
import { useLanguage, useTranslate } from './LanguagePicker';
import styles from './AcademyMissions.module.css';

type Finish = (stars: number) => void;
type Translate = ReturnType<typeof useTranslate>;
type Round = { picture: ReactNode; question: string; options: string[]; answer: number; why: string };

const random = (from: number, to: number) => from + Math.floor(Math.random() * (to - from + 1));
export function shuffled<T>(items: readonly T[]) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = random(0, index);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}
const starsFor = (right: number, total: number) => right / total >= .9 ? 3 : right / total >= .7 ? 2 : right / total >= .5 ? 1 : 0;
const dayText = (date: Date, language: string) => date.toLocaleDateString(language === 'en' ? 'en-GB' : 'tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** Counts down once; `end` runs when the time is over. */
function useCountdown(seconds: number, running: boolean, end: () => void) {
  const [left, setLeft] = useState(seconds);
  const ended = useRef(end);
  ended.current = end;
  useEffect(() => {
    if (!running) return;
    const finish = Date.now() + seconds * 1000;
    const timer = setInterval(() => {
      const rest = Math.max(0, Math.ceil((finish - Date.now()) / 1000));
      setLeft(rest);
      if (!rest) { clearInterval(timer); ended.current(); }
    }, 250);
    return () => clearInterval(timer);
  }, [seconds, running]);
  return left;
}

/* SKT Avı: tap every product that expires within three days. */

function makeShelf() {
  const today = new Date();
  const kinds = [['🥛', 'Süt'], ['🧀', 'Peynir'], ['🥣', 'Yoğurt'], ['🍗', 'Tavuk'], ['🥚', 'Yumurta'], ['🧃', 'Meyve suyu'], ['🍞', 'Ekmek'], ['🧈', 'Tereyağı'], ['🥫', 'Konserve'], ['🍫', 'Çikolata'], ['🥗', 'Salata'], ['🍦', 'Dondurma']] as const;
  return shuffled(kinds.map(([icon, name], index) => {
    const days = index < 5 ? random(-4, 3) : random(6, 90);
    return { icon, name, risky: days <= 3, date: new Date(today.getFullYear(), today.getMonth(), today.getDate() + days) };
  }));
}

function ExpiryHunt({ finish }: { finish: Finish }) {
  const t = useTranslate();
  const language = useLanguage();
  const [shelf] = useState(makeShelf);
  const [picked, setPicked] = useState<number[]>([]);
  const [over, setOver] = useState(false);
  const end = () => setOver(true);
  const left = useCountdown(60, !over, end);
  const right = shelf.filter((item, index) => item.risky === picked.includes(index)).length;
  return <>
    <p className={styles.status}>{t('Bugün')}: <strong>{dayText(new Date(), language)}</strong><span role="timer">⏱ {left}</span></p>
    <div className={styles.shelf}>{shelf.map((item, index) => {
      const chosen = picked.includes(index);
      return <button key={item.name} type="button" disabled={over} aria-pressed={chosen} data-result={over ? (item.risky === chosen ? 'right' : 'wrong') : undefined}
        onClick={() => setPicked(chosen ? picked.filter(other => other !== index) : [...picked, index])}>
        <span aria-hidden="true">{item.icon}</span><strong>{t(item.name)}</strong><small>{t('SKT')} {dayText(item.date, language)}</small></button>;
    })}</div>
    {over ? <p className={styles.why} role="status">{t('{right} / {count} ürünü doğru ayırdın. Tarihi geçen veya 3 gün içinde dolan {risky} ürün vardı.',
      { right, count: shelf.length, risky: shelf.filter(item => item.risky).length })}</p> : null}
    <button type="button" className="button" onClick={over ? () => finish(starsFor(right, shelf.length)) : end}>{t(over ? 'Sonucu gör' : 'Kontrolü bitir')}</button>
  </>;
}

/* Question rounds: manager decisions, cross-dock and shelf counting. */

/** `last` is the text of the final button. */
export function Rounds({ make, finish, seconds, last: ending = 'Sonucu gör' }: { make: (t: Translate) => Round[]; finish: Finish; seconds?: number; last?: string }) {
  const t = useTranslate();
  const [rounds] = useState(() => make(t));
  const [index, setIndex] = useState(0);
  const [right, setRight] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const round = rounds[index];
  const left = useCountdown(seconds ?? 0, Boolean(seconds), () => finish(starsFor(right, rounds.length)));
  const last = index === rounds.length - 1;
  function choose(option: number) {
    setChoice(option);
    if (option === round.answer) setRight(right + 1);
  }
  function next() {
    if (last) return finish(starsFor(right, rounds.length));
    setIndex(index + 1);
    setChoice(null);
  }
  return <>
    <p className={styles.status}>{index + 1} / {rounds.length}<strong>✓ {right}</strong>{seconds && <span role="timer">⏱ {left}</span>}</p>
    <div className={styles.round} key={index}>
      {round.picture}
      <p className={styles.question}>{round.question}</p>
      <div className={styles.options}>{round.options.map((option, number) => <button key={option} type="button" disabled={choice !== null} onClick={() => choose(number)}
        data-result={choice === null ? undefined : number === round.answer ? 'right' : number === choice ? 'wrong' : undefined}>{option}</button>)}</div>
    </div>
    {choice !== null && <><p className={styles.why} role="status">{choice === round.answer ? `✓ ${t('Doğru.')} ` : `✗ ${t('Olmadı.')} `}{round.why}</p>
      <button type="button" className="button" onClick={next} autoFocus>{t(last ? ending : 'Sıradaki')}</button></>}
  </>;
}

const requests = [
  ['Süt 1 L · Lot MU-001 · 6 adet', '“Rafta 6 adet, SKT’ye 1 gün kaldı. Ayrılsın.” Fotoğraf ekli.', 0, 'Ürün, lot, miktar ve gerekçe tam; riskli ürünün ayrılması uygun.'],
  ['Peynir 500 g · Lot yok · 4 adet', '“Tarihi geçmiş galiba.”', 2, 'Lot yok ve tarih kesin değil. Ek kontrol istenir.'],
  ['Tavuk but · Lot T-18 · 3 adet', '“SKT geçmiş ama indirimle satalım.”', 1, 'Son tüketim tarihi geçmiş gıda satışa sunulmaz.'],
  ['Deterjan 4 L · Lot D-7 · 2 adet', '“Kapağı kırık, sızdırıyor. Depoya iade.” Fotoğraf ekli.', 0, 'Hasar açık, miktar ve lot belli; iade uygun.'],
  ['Yoğurt 1 kg · Lot Y-22 · 5 adet', '“Sistem 20, sayım 15.” Sayım tek sefer yapılmış.', 2, 'Fark kesinleşmeden önce ikinci sayım istenir.'],
  ['Bebek maması · Lot B-3 · 8 adet', '“RKS blokajlı ama müşteri istiyor, açalım.”', 1, 'Blokaj müşteri isteğiyle kalkmaz; yetkili sistem doğrulaması gerekir.'],
  ['Makarna 500 g · Lot M-9 · 12 adet', '“Koli ıslanmış, ambalajlar yumuşak. İade.” Fotoğraf ekli.', 0, 'Gerekçe ve kanıt yeterli; iade uygun.'],
  ['Zeytinyağı 1 L · Lot Z-5 · 1 adet', '“İade.”', 2, 'Gerekçe yok. Nedenin yazılması istenir.'],
  ['Dondurma · Lot D-40 · 10 adet', '“Geçici blokaj yarın bitiyor, bugün rafa koydum.”', 1, 'Bitiş zamanı dolmadan ürün açılmaz.'],
  ['Çay 1 kg · Lot Ç-11 · 3 adet', '“Sistem 18, iki kez saydım 15. Düzeltme talebi.” İrsaliye no ekli.', 0, 'İki sayım ve belge var; düzeltme talebi uygun.'],
] as const;

const decisionRounds = (t: Translate) => shuffled(requests).slice(0, 6).map(([product, note, answer, why]): Round => ({
  picture: <div className={styles.request}><strong>{t(product)}</strong><p>{t(note)}</p></div>,
  question: t('Yönetici sensin. Kararın ne?'), options: ['Onayla', 'Reddet', 'Ek kontrol iste'].map(option => t(option)), answer, why: t(why) }));

function dockRounds(t: Translate): Round[] {
  const docks = ['Mağaza A', 'Mağaza B', 'Mağaza C'].map(name => t(name));
  return shuffled([0, 1, 2, 0, 1, 2, 3, 3]).map(target => {
    const label = docks[target === 3 ? random(0, 2) : target];
    const problem = t(target === 3 ? shuffled(['RKS blokajlı', 'SKT geçmiş', 'Adet belgeden eksik'])[0] : 'Kontrol tamam');
    return { picture: <div className={styles.parcel}><span aria-hidden="true">📦</span><strong>→ {label}</strong><small data-problem={target === 3 || undefined}>{problem}</small></div>,
      question: t('Koli hangi çıkışa gidiyor?'), options: [...docks, t('Ayır ve bildir')], answer: target,
      why: target === 3 ? t('“{problem}” olan koli sevkiyata uygun değildir.', { problem }) : t('Etiket {dock} gösteriyor.', { dock: label }) };
  });
}

function countRounds(t: Translate): Round[] {
  return Array.from({ length: 5 }, () => {
    const counted = random(9, 24);
    const difference = shuffled([-3, -2, -1, 0, 1, 2, 3])[0];
    const system = counted - difference;
    const label = (value: number) => value === 0 ? t('Fark yok') : t(value < 0 ? '{count} eksik' : '{count} fazla', { count: Math.abs(value) });
    const options = shuffled([difference, ...shuffled([-3, -2, -1, 0, 1, 2, 3].filter(value => value !== difference)).slice(0, 2)]);
    return { picture: <div className={styles.boxes} role="img" aria-label={t('Rafta {count} kutu var', { count: counted })}>{Array.from({ length: counted }, (_, box) => <span key={box} aria-hidden="true">🥫</span>)}</div>,
      question: t('Sistem stoku {count}. Rafı say: fark nedir?', { count: system }), options: options.map(label), answer: options.indexOf(difference),
      why: t('Rafta {counted} adet var. {counted} − {system} = {difference}.', { counted, system, difference: `${difference > 0 ? '+' : ''}${difference}` }) };
  });
}

/* Doğru Sıra: rebuild a process by tapping its steps in order. */

const processes: [string, string[]][] = [
  ['Depoya iade', ['Ürünü say ve iade kaydı aç', 'Yönetici iadeyi değerlendirsin', 'Ürünü araca yükle, gönderimi kaydet', 'Depoda adedi karşılaştır', 'Teslimi kaydet']],
  ['SKT kontrolü', ['Barkodu okut', 'Ürün kartını fiziksel ürünle karşılaştır', 'Lotu, tarihi ve adedi yaz', 'Gerekçeli talebi gönder', 'Kararı geçmişten kontrol et']],
  ['Stok farkı', ['Reyonu ve depoyu say', 'Farkı görünce yeniden say', 'Sistem stokunu ve sayımı kaydet', 'Düzeltme talebi oluştur', 'Yetkili sistemde düzeldiğini doğrula']],
];

function OrderGame({ finish }: { finish: Finish }) {
  const t = useTranslate();
  const [[title, steps]] = useState(() => shuffled(processes)[0]);
  const [pool] = useState(() => shuffled(steps));
  const [done, setDone] = useState(0);
  const [misses, setMisses] = useState(0);
  const [wrong, setWrong] = useState('');
  const complete = done === steps.length;
  function tap(step: string) {
    if (step === steps[done]) { setDone(done + 1); setWrong(''); } else { setMisses(misses + 1); setWrong(step); }
  }
  return <>
    <p className={styles.status}><strong>{t(title)}</strong><span>{t('Hata')}: {misses}</span></p>
    <ol className={styles.ordered}>{steps.slice(0, done).map(step => <li key={step}>{t(step)}</li>)}</ol>
    {!complete && <p className={styles.question}>{t('{count}. adım hangisi?', { count: done + 1 })}</p>}
    <div className={styles.options}>{pool.filter(step => steps.indexOf(step) >= done).map(step =>
      <button key={step} type="button" data-result={wrong === step ? 'wrong' : undefined} onClick={() => tap(step)}>{t(step)}</button>)}</div>
    {wrong && <p className={styles.why} role="status">{t('Bu adım daha sonra geliyor.')}</p>}
    {complete && <button type="button" className="button" autoFocus onClick={() => finish(misses === 0 ? 3 : misses <= 2 ? 2 : 1)}>{t('Sonucu gör')}</button>}
  </>;
}

/* Modül Eşleştirme: a memory game that pairs module names with what they do. */

const pairs = [['MuExpiry', 'SKT takibi'], ['MuBlock', 'Blokajlı ürün'], ['MuReturn', 'Depoya iade'], ['MuDifference', 'Stok farkı'], ['MuApproval', 'Yönetici onayı'], ['MuLog', 'Karar geçmişi']] as const;

function MatchGame({ finish }: { finish: Finish }) {
  const t = useTranslate();
  const [cards] = useState(() => shuffled(pairs.flatMap((pair, index) => pair.map(text => ({ text, pair: index })))));
  const [open, setOpen] = useState<number[]>([]);
  const [found, setFound] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const complete = found.length === pairs.length;
  useEffect(() => {
    if (open.length < 2) return;
    const timer = setTimeout(() => setOpen([]), 900);
    return () => clearTimeout(timer);
  }, [open]);
  function turn(index: number) {
    const next = open.length === 2 ? [index] : [...open, index];
    setOpen(next);
    if (next.length < 2) return;
    setMoves(moves + 1);
    if (cards[next[0]].pair === cards[next[1]].pair) setFound([...found, cards[index].pair]);
  }
  return <>
    <p className={styles.status}>{t('Hamle')}: <strong>{moves}</strong><span>{found.length} / {pairs.length}</span></p>
    <div className={styles.cards}>{cards.map((card, index) => {
      const matched = found.includes(card.pair);
      const shown = matched || open.includes(index);
      return <button key={card.text} type="button" disabled={shown} data-shown={shown || undefined} data-result={matched ? 'right' : undefined}
        aria-label={shown ? t(card.text) : t('Kapalı kart {count}', { count: index + 1 })} onClick={() => turn(index)}>{shown ? t(card.text) : '?'}</button>;
    })}</div>
    {complete && <button type="button" className="button" autoFocus onClick={() => finish(moves <= 11 ? 3 : moves <= 16 ? 2 : 1)}>{t('Sonucu gör')}</button>}
  </>;
}

const missions: { id: MissionId; icon: string; name: string; text: string; play: (finish: Finish) => ReactNode }[] = [
  { id: 'expiry-hunt', icon: '🕵️', name: 'SKT Avı', text: 'Tarihi geçen veya 3 gün içinde dolacak ürünleri 60 saniyede bul.', play: finish => <ExpiryHunt finish={finish} /> },
  { id: 'decision', icon: '⚖️', name: 'Karar Sende', text: 'Yönetici koltuğuna otur: onayla, reddet veya ek kontrol iste.', play: finish => <Rounds make={decisionRounds} finish={finish} /> },
  { id: 'dock', icon: '📦', name: 'Koli Yarışı', text: '60 saniyede 8 koliyi doğru çıkışa gönder, sorunluları ayır.', play: finish => <Rounds make={dockRounds} finish={finish} seconds={60} /> },
  { id: 'shelf-count', icon: '🔢', name: 'Raf Sayımı', text: 'Raftaki kutuları say, sistem stokuyla farkını bul.', play: finish => <Rounds make={countRounds} finish={finish} /> },
  { id: 'order', icon: '🧩', name: 'Doğru Sıra', text: 'Karışık adımları doğru sıraya diz.', play: finish => <OrderGame finish={finish} /> },
  { id: 'match', icon: '🃏', name: 'Modül Eşleştirme', text: 'Modülü göreviyle eşleştir, kartların yerini aklında tut.', play: finish => <MatchGame finish={finish} /> },
];

export function Stars({ count }: { count: number }) {
  const t = useTranslate();
  return <span className={styles.stars} role="img" aria-label={t('3 üzerinden {count} yıldız', { count })}>{[1, 2, 3].map(star =>
    <span key={star} data-on={star <= count || undefined} aria-hidden="true">★</span>)}</span>;
}

export default function AcademyMissions({ results, star, save }: { results: Missions; star: number; save: (id: MissionId, stars: number) => Promise<void> }) {
  const t = useTranslate();
  const [active, setActive] = useState<MissionId | null>(null);
  const [game, setGame] = useState(0);
  const [stars, setStars] = useState<number | null>(null);
  const [error, setError] = useState('');
  const top = useRef<HTMLElement>(null);
  const mission = missions.find(item => item.id === active);

  function start(id: MissionId | null) {
    setActive(id);
    setGame(game + 1);
    setStars(null);
    setError('');
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'nearest' }));
  }
  async function finish(result: number) {
    setStars(result);
    try { await save(active!, result); } catch { setError('Sonuç kaydedilemedi. Bağlantınızı kontrol edip tekrar oynayın.'); }
  }

  return <section ref={top} className={styles.missions} aria-label={t('Görevler')}>
    {mission ? <div className={styles.game}>
      <header><h2><span aria-hidden="true">{mission.icon}</span> {t(mission.name)}</h2><button type="button" onClick={() => start(null)}>{t('Görevlere dön')}</button></header>
      {stars === null ? <div key={game}><p>{t(mission.text)}</p>{mission.play(finish)}</div> : <div className={styles.result} role="status">
        <Stars count={stars} />
        <strong>{t(['Olmadı, bir daha dene!', 'Güzel başlangıç!', 'Çok iyi!', 'Mükemmel!'][stars])}</strong>
        <p>{t('+{count} puan', { count: stars * star })} · {t('Her görevde yalnızca en iyi sonucun sayılır.')}</p>
        {error && <p className={styles.error} role="alert">{t(error)}</p>}
        <div className={styles.buttons}><button type="button" className="button" onClick={() => start(mission.id)}>{t('Tekrar oyna')}</button>
          <button type="button" onClick={() => start(null)}>{t('Başka görev seç')}</button></div>
      </div>}
    </div> : <div className={styles.list}>{missions.map(item => <button key={item.id} type="button" onClick={() => start(item.id)}>
      <span className={styles.icon} aria-hidden="true">{item.icon}</span><strong>{t(item.name)}</strong><span>{t(item.text)}</span><Stars count={results[item.id] ?? 0} /></button>)}</div>}
  </section>;
}
