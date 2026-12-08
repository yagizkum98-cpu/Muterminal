import { useEffect, useRef, useState } from 'react';
import { useLanguage, useTranslate } from './LanguagePicker';
import styles from './Market.module.css';

/** Combined stores of the ten leading chains at the end of 2025. */
const targetStores = 51_916;
const sourceReport = 'https://www.fas.usda.gov/data/gain-report/2026/06/Retail%20Foods%20Annual_Ankara_Turkiye_TU2026-0018.pdf';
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
    element.setAttribute('data-animate', '');
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      element.setAttribute('data-visible', '');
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
  const order = (index: number) => ({ '--order': index }) as React.CSSProperties;
  return <section ref={section} className={`wrap ${styles.section}`} id="pazar" aria-labelledby="market-title">
    <div className={styles.panel}>
      <div className={styles.intro}>
        <div>
          <p className={styles.kicker}>{t('Pazar ve hedef')}</p>
          <h2 id="market-title">{t('Pazar büyük.')}</h2>
          <p>{t('Türkiye’de on binlerce zincir market ve perakende mağazası faaliyet gösteriyor. Her gün milyonlarca ürünün stok, son kullanma tarihi, iade ve operasyonel kontrol süreçleri yönetiliyor.')}</p>
          <p>{t('Ancak ürün kontrolleri, personel kararları ve yönetici onayları her zaman tek bir dijital iş akışında birleşmiyor.')}</p>
        </div>
        <strong className={styles.claim}>{t('Biz bunu değiştiriyoruz.')}</strong>
      </div>
      <table className={styles.table} aria-label={t('Pazar ve hedef')}>
        <tbody>
          <tr style={order(0)}>
            <th scope="row">{t('Pazarın boyutu')}</th>
            <td className={styles.figure}>
              <span className={styles.srOnly}>{number(targetStores)}</span>
              <span className={styles.number} aria-hidden="true">{number(count)}</span> <span className={styles.unit}>{t('mağaza')}</span>
            </td>
            <td>{t('Türkiye’nin önde gelen 10 gıda perakende zincirine yönelik tahmini hedef pazar (TAM).')}
              <small className={styles.source}>{t('Kaynak')}: <a href={sourceReport} target="_blank" rel="noopener noreferrer">USDA FAS, Retail Foods Annual – Türkiye (TU2026-0018)</a>,{' '}
                {t('30 Haziran 2026; 2025 yıl sonu mağaza sayısı')}</small></td>
          </tr>
          <tr style={order(1)}>
            <th scope="row">{t('Pilot')}</th>
            <td className={styles.figure}>{t('Ulusal market zinciri')} <span className={styles.unit}>{t('2027 Hedefi')}</span></td>
            <td><ol className={styles.steps}>{pilotSteps.map((stores, index) => <li key={stores} style={order(index)}>
              <span className={styles.bar} aria-hidden="true" />
              <strong>{stores}</strong> <span>{t(index ? 'mağaza' : 'pilot mağaza')}</span>
            </li>)}</ol></td>
          </tr>
          <tr style={order(2)}>
            <th scope="row">{t('Gelir modeli')}</th>
            <td className={styles.figure}><span className={styles.number}>3</span> <span className={styles.unit}>{t('Katman')}</span></td>
            <td><ul className={styles.layers}>{revenueLayers.map((layer, index) => <li key={layer} style={order(index)}>{t(layer)}</li>)}</ul></td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>;
}
