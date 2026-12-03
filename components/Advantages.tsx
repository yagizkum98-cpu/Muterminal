import { useEffect, useRef } from 'react';
import { useTranslate } from './LanguagePicker';
import styles from './Advantages.module.css';

const advantages = [
  ['⏱️', 'Zaman Tasarrufu', 'Kontrol süreçlerini hızlandırır.'],
  ['📦', 'Daha Az Ürün Kaybı', 'Ürün kayıplarını ve gıda israfını azaltmayı hedefler.'],
  ['⚡', 'Hızlı Karar', 'Karar ve onay süreçlerini kolaylaştırır.'],
  ['🔎', 'Dijital İzlenebilirlik', 'Ürün kararlarını kayıt altına alır.'],
  ['🏢', 'Merkezi Yönetim', 'Operasyonları tek platformda yönetir.'],
  ['📱', 'Kolay Kullanım', 'Barkod ve QR tabanlı işlemler sunar.'],
  ['🔗', 'Entegrasyon', 'ERP ve WMS uyumuna yönelik tasarlanır.'],
  ['📈', 'Ölçeklenebilirlik', 'Farklı büyüklükteki işletmelere uyarlanabilir.'],
] as const;

export default function Advantages() {
  const t = useTranslate();
  const grid = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const cards = grid.current?.querySelectorAll('li');
    if (!cards || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        entry.target.setAttribute('data-visible', '');
        observer.unobserve(entry.target);
      }
    }, { rootMargin: '0px 0px -10% 0px' });
    cards.forEach(card => { card.setAttribute('data-animate', ''); observer.observe(card); });
    return () => observer.disconnect();
  }, []);
  return <section className={`wrap ${styles.section}`} id="avantajlar" aria-labelledby="advantages-title">
    <header className={styles.heading}>
      <p className={styles.kicker}>{t('Neden MuTerminal?')}</p>
      <h2 id="advantages-title">{t('Avantajlar')}</h2>
    </header>
    <ul ref={grid} className={styles.grid}>
      {advantages.map(([icon, title, text], index) => <li key={title} className={styles.card} style={{ '--delay': `${(index % 4) * 80}ms` } as React.CSSProperties}>
        <span className={styles.icon} aria-hidden="true">{icon}</span>
        <h3>{t(title)}</h3>
        <p>{t(text)}</p>
      </li>)}
    </ul>
  </section>;
}
