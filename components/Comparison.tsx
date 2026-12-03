import { useTranslate } from './LanguagePicker';
import styles from './Comparison.module.css';

const rows = [
  ['Kontrol kaydı', 'Kâğıt, defter ve Excel', 'Barkod ve QR ile dijital kayıt'],
  ['SKT takibi', 'Gözle ve elle kontrol', 'Lot ve SKT bazında risk listesi'],
  ['Karar ve onay', 'Sözlü, telefon veya mesajla', 'Gerekçeli talep, tek ekrandan onay'],
  ['İzlenebilirlik', 'Dağınık, kaybolabilen kayıtlar', 'Ürün ve lot bazında karar geçmişi'],
  ['Raporlama', 'Elle derlenen tablolar', 'Tek tıkla indirilen raporlar'],
  ['Yönetim', 'Her şube ayrı takip edilir', 'Firma, şube ve personel tek platformda'],
  ['Erişim', 'Ofise ve masaya bağlı', 'Masaüstünde ve mobilde'],
] as const;

export default function Comparison() {
  const t = useTranslate();
  return <section className={`wrap ${styles.section}`} id="karsilastirma" aria-labelledby="comparison-title">
    <header className={styles.heading}>
      <p className={styles.kicker}>{t('Karşılaştırma')}</p>
      <h2 id="comparison-title">{t('Geleneksel sistemler vs MuTerminal')}</h2>
    </header>
    <div className={styles.frame}>
      <table className={styles.table}>
        <thead><tr>
          <th scope="col"><span className={styles.srOnly}>{t('Konu')}</span></th>
          <th scope="col" className={styles.old}>{t('Geleneksel sistemler')}</th>
          <th scope="col" className={styles.mu}>MuTerminal</th>
        </tr></thead>
        <tbody>{rows.map(([topic, before, after], index) => <tr key={topic} style={{ '--row': index } as React.CSSProperties}>
          <th scope="row">{t(topic)}</th>
          <td className={styles.old}><span className={styles.cross} aria-hidden="true">✕</span>{t(before)}</td>
          <td className={styles.mu}><span className={styles.check} aria-hidden="true">✓</span>{t(after)}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
