import { useState } from 'react';
import { formatSubscriptionPrice } from '../lib/subscription-catalog';
import styles from './Pricing.module.css';

/** Shows the net price with "+ KDV"; the VAT-inclusive price appears only on request. */
export default function VatPrice({ net, gross, label }: { net: number; gross: number; label?: string }) {
  const [open, setOpen] = useState(false);
  return <span className={styles.priceLine}>
    {label && <><span className={styles.priceLabel}>{label}</span>{' '}</>}
    <strong className={styles.priceAmount}>{formatSubscriptionPrice(net)} <span className={styles.plusVat}>+ KDV</span></strong>{' '}
    <span className={styles.priceTax}>
      {open && <span className={styles.grossPrice} role="status">KDV dahil {formatSubscriptionPrice(gross)}</span>}{' '}
      <button type="button" className={styles.vatToggle} aria-expanded={open}
        onClick={event => { event.preventDefault(); event.stopPropagation(); setOpen(!open); }}>
        {open ? 'Gizle' : 'Fiyatı gör'}
      </button>
    </span>
  </span>;
}
