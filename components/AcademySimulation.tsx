import { useState } from 'react';
import type { SimulationStep } from '../lib/academy';
import { Stars } from './AcademyMissions';
import { useTranslate } from './LanguagePicker';
import styles from './AcademyMissions.module.css';

/** A branching case on sample data: every choice shows its consequence and the right one opens the next step. */
export default function AcademySimulation({ steps, star, save }: { steps: SimulationStep[]; star: number; save: (stars: number) => Promise<void> }) {
  const t = useTranslate();
  const [at, setAt] = useState(0);
  const [tried, setTried] = useState<number[]>([]);
  const [misses, setMisses] = useState(0);
  const [stars, setStars] = useState<number | null>(null);
  const [error, setError] = useState('');
  const step = steps[at];
  const solved = tried.includes(step.answer);
  const latest = tried[tried.length - 1];

  function choose(option: number) {
    setTried([...tried, option]);
    if (option !== step.answer) setMisses(misses + 1);
  }
  async function next() {
    if (at < steps.length - 1) {
      setAt(at + 1);
      return setTried([]);
    }
    const result = misses === 0 ? 3 : misses <= Math.ceil(steps.length / 3) ? 2 : 1;
    setStars(result);
    setError('');
    try { await save(result); } catch { setError('Sonuç kaydedilemedi. Bağlantınızı kontrol edip tekrar oynayın.'); }
  }
  function restart() {
    setAt(0);
    setTried([]);
    setMisses(0);
    setStars(null);
  }

  if (stars !== null) return <div className={styles.missions}><div className={styles.result} role="status"><Stars count={stars} />
    <strong>{t(misses ? 'Simülasyonu tamamladınız' : 'Hatasız tamamladınız!')}</strong>
    <p>{t('{count} yanlış seçim', { count: misses })} · {t('+{count} puan', { count: stars * star })}</p>
    {error && <p className={styles.error} role="alert">{t(error)}</p>}
    <div className={styles.buttons}><button type="button" className="button" onClick={restart}>{t('Yeniden dene')}</button></div></div></div>;
  return <div className={styles.missions}>
    <p className={styles.status}><strong>{t('Demo')}</strong>{t('Örnek veridir; gerçek stok, onay veya karar kaydı değişmez.')}<span>{at + 1} / {steps.length}</span></p>
    <div className={styles.round} key={at}>
      <div className={styles.request}><strong>{step.item}</strong><p>{step.info}</p></div>
      <p className={styles.question}>{step.question}</p>
      <div className={styles.choices}>{step.options.map((option, number) => <button key={number} type="button" disabled={solved || tried.includes(number)} onClick={() => choose(number)}
        data-result={tried.includes(number) ? number === step.answer ? 'right' : 'wrong' : undefined}>{option.text}</button>)}</div>
    </div>
    <div aria-live="polite">{latest !== undefined && <p className={styles.why} data-wrong={!solved || undefined}>{solved ? '✓ ' : '✗ '}{step.options[latest].feedback}{!solved && ` ${t('Başka bir seçenek deneyin.')}`}</p>}</div>
    {solved && <button type="button" className="button" onClick={next}>{t(at === steps.length - 1 ? 'Sonucu gör' : 'Sıradaki')}</button>}
  </div>;
}
