import { useEffect, useState } from 'react';
import { formatSubscriptionPrice, formatUsd, inTry, type UsdRate } from '../lib/subscription-catalog';
import styles from './Pricing.module.css';

/** Marketing price: the net USD amount with "+ KDV" and its value in TL at the current rate. */
export default function VatPrice({ net, rate, label }: { net: number; rate: UsdRate; label?: string }) {
  return <span className={styles.priceLine}>
    {label && <><span className={styles.priceLabel}>{label}</span>{' '}</>}
    <strong className={styles.priceAmount}>{formatUsd(net)} <span className={styles.plusVat}>+ KDV</span></strong>{' '}
    <span className={styles.priceTry}>≈ {formatSubscriptionPrice(inTry(net, rate).net)} + KDV</span>
  </span>;
}

/** Keeps the rate of an open page current: every five minutes and when the visitor returns to the tab. */
export function useUsdRate(initial: UsdRate) {
  const [rate, setRate] = useState(initial);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      if (document.hidden) return;
      fetch('/api/exchange-rate', { signal: controller.signal }).then(response => response.ok ? response.json() : null)
        .then((latest: UsdRate | null) => { if (latest) setRate(latest); }).catch(() => undefined);
    };
    const timer = setInterval(refresh, 5 * 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  return rate;
}

export function RateNote({ rate }: { rate: UsdRate }) {
  return <p className={styles.rateNote}>1 USD = {rate.rate.toLocaleString('tr-TR', { minimumFractionDigits: 4 })} TL · TCMB döviz satış kuru,{' '}
    <time dateTime={rate.date}>{rate.date.split('-').reverse().join('.')}</time></p>;
}
