import { useTranslate } from './LanguagePicker';
import styles from './Academy.module.css';

export function Bar({ value }: { value: number }) {
  const t = useTranslate();
  return <div className={styles.bar} role="progressbar" aria-label={t('Eğitim ilerlemesi')} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
    <span style={{ width: `${value}%` }} />
  </div>;
}
