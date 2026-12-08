import { useEffect, useRef, useState } from 'react';
import { useLanguage, useTranslate } from './LanguagePicker';
import styles from './Market.module.css';

/** Combined stores of the ten leading chains at the end of 2025 (USDA FAS report TU2026-0018, 30 June 2026). */
const targetStores = 51_916;
const pilotSteps = ['1', '5', '25', '100+'];
const revenueLayers = ['Mağaza başına SaaS aboneliği', 'Ek modül abonelikleri', 'Kurumsal entegrasyon ve destek hizmetleri'];

/** The final figure is in the page from the start; it counts up once when the section is first seen. */
function useReveal() {
  const section = useRef<HTMLElement>(null);
  const [count, setCount] = useState(targetStores);
  useEffect(() => {
    const element = section.current;
    if (!element || !('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, Math.max(0, (now - start) / 1800));
        setCount(Math.round(targetStores * (1 - (1 - progress) ** 4)));
        if (progress < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }, { threshold: .15 });
    observer.observe(element);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, []);
  return { section, count };
}

export default function Market() {
  const t = useTranslate();
  const language = useLanguage();
  const { section, count } = useReveal();
  const number = (value: number) => value.toLocaleString(language === 'en' ? 'en-US' : 'tr-TR');
  return <section ref={section} className={styles.section} id="pazar" aria-labelledby="market-title">
    <div className="wrap">
      <div className={styles.heading}>
        <p className={styles.kicker}>{t('Pazar ve hedef')}</p>
        <h2 id="market-title">{t('Pazar büyük.')}</h2>
        <p>{t('Ancak ürün kontrolleri, personel kararları ve yönetici onayları her zaman tek bir dijital iş akışında birleşmiyor.')}{' '}
          <strong>{t('Biz bunu değiştiriyoruz.')}</strong></p>
      </div>
      <div className={styles.cards}>
        <article className={styles.card}>
          <h3>{t('Pazarın boyutu')}</h3>
          <p className={styles.figure}>
            <span className={styles.srOnly}>{number(targetStores)}</span>
            <span className={styles.number} aria-hidden="true">{number(count)}</span> <span>{t('mağaza')}</span>
          </p>
          <p>{t('Türkiye’nin önde gelen 10 gıda perakende zincirine yönelik tahmini hedef pazar (TAM).')}</p>
        </article>
        <article className={styles.card}>
          <h3>{t('Pilot')}</h3>
          <p className={styles.figure}><span className={styles.number}>2027</span> <span>{t('Hedefi')}</span></p>
          <p>{t('Ulusal market zinciri')}</p>
          <ol className={styles.steps}>{pilotSteps.map((stores, index) => <li key={stores}>
            <strong>{stores}</strong> <span>{t(index ? 'mağaza' : 'pilot mağaza')}</span>
          </li>)}</ol>
        </article>
        <article className={styles.card}>
          <h3>{t('Gelir modeli')}</h3>
          <p className={styles.figure}><span className={styles.number}>3</span> <span>{t('Katman')}</span></p>
          <ol className={styles.layers}>{revenueLayers.map(layer => <li key={layer}>{t(layer)}</li>)}</ol>
        </article>
      </div>
    </div>
  </section>;
}
