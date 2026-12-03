import { useEffect, useRef } from 'react';
import { useTranslate } from './LanguagePicker';
import styles from './Advantages.module.css';

const advantages = [
  ['⏱️', 'Zaman Tasarrufu', 'Manuel kontrol süreçlerini hızlandırır.'],
  ['💰', 'Maliyet Avantajı', 'Operasyonel maliyetlerin azaltılmasına yardımcı olur.'],
  ['📦', 'Ürün Kaybının Azaltılması', 'SKT ve stok kontrolleriyle ürün kayıplarını önlemeyi hedefler.'],
  ['🥗', 'Gıda İsrafının Azaltılması', 'Son kullanma tarihi yaklaşan ürünlerin erken tespitini sağlar.'],
  ['👥', 'Personel Verimliliği', 'Çalışanların iş yükünü azaltır.'],
  ['🎯', 'Hata Oranının Azaltılması', 'Manuel işlemlerden kaynaklanan hataları en aza indirmeyi hedefler.'],
  ['⚡', 'Hızlı Karar Alma', 'Operasyonel karar süreçlerini kolaylaştırır.'],
  ['🔎', 'Dijital İzlenebilirlik', 'Tüm işlemlerin kayıt altına alınmasını sağlar.'],
  ['🏢', 'Merkezi Yönetim', 'Mağaza ve depo operasyonlarını tek platformda birleştirir.'],
  ['📱', 'Kolay Kullanım', 'Barkod ve QR tabanlı işlem deneyimi sunar.'],
  ['🧩', 'Modüler Yapı', 'İşletmelerin ihtiyaçlarına göre modül seçmesine olanak tanır.'],
  ['🔗', 'Entegrasyon', 'Mevcut ERP ve WMS sistemleriyle uyumlu çalışacak şekilde tasarlanır.'],
  ['📈', 'Ölçeklenebilirlik', 'Küçük marketlerden büyük perakende zincirlerine uyarlanabilir.'],
  ['🏷️', 'Uygun Maliyetli Abonelik', 'Farklı işletme bütçelerine uygun paketler sunar.'],
  ['📊', 'Veriye Dayalı Yönetim', 'Raporlama ve analizlerle yöneticilerin kararlarını destekler.'],
  ['🌱', 'Sürdürülebilirlik', 'Kâğıt tüketiminin ve kaynak israfının azaltılmasına katkı sağlar.'],
  ['🤖', 'Yapay Zekâ Potansiyeli', 'Gelecekte risk analizi, tahminleme ve akıllı karar desteği sunabilir.'],
  ['🏆', 'Rekabet Avantajı', 'İşletmelerin daha hızlı, kontrollü ve verimli çalışmasını destekler.'],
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
      {advantages.map(([icon, title, text], index) => <li key={title} className={styles.card} style={{ '--delay': `${(index % 6) * 70}ms` } as React.CSSProperties}>
        <span className={styles.icon} aria-hidden="true">{icon}</span>
        <h3>{t(title)}</h3>
        <p>{t(text)}</p>
      </li>)}
    </ul>
  </section>;
}
