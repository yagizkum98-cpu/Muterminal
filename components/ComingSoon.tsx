import styles from './ComingSoon.module.css';

/** Animated "in development" visual shown where the add-on modules will open. */
export default function ComingSoon({ title, text, compact = false }: { title: string; text: string; compact?: boolean }) {
  return <section className={styles.soon} data-compact={compact || undefined} aria-labelledby="coming-soon-title">
    <div className={styles.visual} aria-hidden="true">
      <svg viewBox="0 0 120 120" className={styles.gearLarge}><path d={gear(60, 60, 34, 26, 10)} /><circle cx="60" cy="60" r="11" /></svg>
      <svg viewBox="0 0 120 120" className={styles.gearSmall}><path d={gear(60, 60, 34, 26, 8)} /><circle cx="60" cy="60" r="12" /></svg>
      <span className={styles.orbit}><i /><i /><i /></span>
    </div>
    <div className={styles.copy}>
      <p className={styles.badge}><span className={styles.pulse} />Geliştiriliyor</p>
      <h2 id="coming-soon-title">{title}</h2>
      <p>{text}</p>
      <div className={styles.progress}><span /></div>
    </div>
  </section>;
}

function gear(cx: number, cy: number, outer: number, inner: number, teeth: number) {
  const points: string[] = [];
  const step = (Math.PI * 2) / (teeth * 4);
  for (let index = 0; index < teeth * 4; index++) {
    const radius = index % 4 < 2 ? outer : inner;
    const angle = index * step;
    points.push(`${(cx + radius * Math.cos(angle)).toFixed(2)},${(cy + radius * Math.sin(angle)).toFixed(2)}`);
  }
  return `M${points.join('L')}Z`;
}
