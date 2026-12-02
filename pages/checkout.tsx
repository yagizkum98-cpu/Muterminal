import Head from 'next/head';
import type { GetServerSideProps } from 'next';
import { annualDiscount, formatSubscriptionPrice, subscriptionTotals, vatRate } from '../lib/subscription-catalog';
import { billingPeriods, calculateSubscriptionQuote, parseSubscriptionSelection, subscriptionSelectionHref,
  type SubscriptionSelection } from '../lib/subscription-selection';
import styles from '../components/Pricing.module.css';

type Props = {
  selection: SubscriptionSelection;
  items: { id: string; name: string; net: number }[];
  total: { net: number; vat: number; gross: number };
};

export const getServerSideProps: GetServerSideProps<Props> = async ({ query, res }) => {
  res.setHeader('Cache-Control', 'no-store');
  const selection = parseSubscriptionSelection(query);
  if (!selection) return { redirect: { destination: '/pricing', permanent: false } };
  const { plan, modules, total } = calculateSubscriptionQuote(selection);
  const items = [plan, ...modules].map(item => ({
    id: item.id, name: item.name, net: subscriptionTotals(item.price, selection.stores)[selection.period].net,
  }));
  return { props: { selection, items, total } };
};

export default function Checkout({ selection, items, total }: Props) {
  const editHref = subscriptionSelectionHref('/pricing', selection);
  return <div className={`${styles.page} ${styles.pricing}`}>
    <Head><title>Ödeme özeti | MuTerminal</title><meta name="robots" content="noindex" /></Head>
    <header className={styles.top}>
      <a href="/" className={styles.brand}><img src="/muterminal-barcode-mark.svg" width="48" height="32" alt="" />MuTerminal</a>
    </header>
    <main className={styles.content}>
      <header className={styles.sectionHeading}>
        <h1 className={styles.checkoutTitle}>Ödeme özeti</h1>
        <p>{billingPeriods[selection.period]} ödeme · {selection.stores} mağaza
          {selection.period === 'annual' && ` · %${annualDiscount} yıllık indirim`}
        </p>
      </header>
      <div className={styles.checkoutLayout}>
        <section className={styles.quote} aria-labelledby="checkout-items-heading">
          <h2 id="checkout-items-heading">Paket ve ek modüller</h2>
          <table className={styles.checkoutItems}>
            <thead><tr><th scope="col">Seçiminiz</th><th scope="col">KDV hariç</th></tr></thead>
            <tbody>{items.map(item => <tr key={item.id}>
              <th scope="row">{item.name}</th><td>{formatSubscriptionPrice(item.net)}</td>
            </tr>)}</tbody>
          </table>
          <a href={editHref}>Abonelik seçimini düzenle</a>
        </section>
        <section className={styles.quote} aria-labelledby="checkout-totals-heading">
          <h2 id="checkout-totals-heading">Ödenecek tutar</h2>
          <dl className={styles.checkoutTotals}>
            <div><dt>KDV hariç ara toplam</dt><dd>{formatSubscriptionPrice(total.net)}</dd></div>
            <div><dt>KDV (%{vatRate})</dt><dd>{formatSubscriptionPrice(total.vat)}</dd></div>
            <div className={styles.grandTotal}><dt>KDV dahil toplam</dt><dd>{formatSubscriptionPrice(total.gross)}</dd></div>
          </dl>
          <a className={styles.checkoutAction} href={subscriptionSelectionHref('/register', selection)}>Abonelik başvurusu yap</a>
          <p className={styles.quoteNotes}>Erişim, ödeme doğrulandıktan sonra açılır.</p>
        </section>
      </div>
    </main>
  </div>;
}
