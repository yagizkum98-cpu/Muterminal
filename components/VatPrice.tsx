import { formatSubscriptionPrice } from '../lib/subscription-catalog';
import styles from './Pricing.module.css';

/** Marketing price: the net amount with "+ KDV". The VAT-inclusive total appears only in the checkout summary. */
export default function VatPrice({ net, label }: { net: number; label?: string }) {
  return <span className={styles.priceLine}>
    {label && <><span className={styles.priceLabel}>{label}</span>{' '}</>}
    <strong className={styles.priceAmount}>{formatSubscriptionPrice(net)} <span className={styles.plusVat}>+ KDV</span></strong>
  </span>;
}
