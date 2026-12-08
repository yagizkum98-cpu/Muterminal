import Head from 'next/head';
import type { GetServerSideProps } from 'next';
import { annualDiscount, formatSubscriptionPrice, formatUsd, inTry, subscriptionTotals, vatRate, type UsdRate } from '../lib/subscription-catalog';
import VatPrice, { RateNote, useUsdRate } from '../components/VatPrice';
import { usdRate } from '../server/exchange-rate';
import { billingPeriods, calculateSubscriptionQuote, parseSubscriptionSelection, subscriptionSelectionHref,
  type SubscriptionSelection } from '../lib/subscription-selection';
import styles from '../components/Pricing.module.css';

type Props = {
  selection: SubscriptionSelection;
  items: { id: string; name: string; net: number }[];
  netUsd: number;
  usd: UsdRate;
};

export const getServerSideProps: GetServerSideProps<Props> = async ({ query, res }) => {
  res.setHeader('Cache-Control', 'no-store');
  const selection = parseSubscriptionSelection(query);
  if (!selection) return { redirect: { destination: '/pricing', permanent: false } };
  const { plan, modules, netUsd } = calculateSubscriptionQuote(selection);
  const items = [plan, ...modules].map(item =>
    ({ id: item.id, name: item.name, net: subscriptionTotals(item.price, selection.stores)[selection.period] }));
  return { props: { selection, items, netUsd, usd: await usdRate() } };
};

export default function Checkout({ selection, items, netUsd, usd }: Props) {
  const rate = useUsdRate(usd);
  const total = inTry(netUsd, rate);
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
            <thead><tr><th scope="col">Seçiminiz</th><th scope="col">Fiyat</th></tr></thead>
            <tbody>{items.map(item => <tr key={item.id}>
              <th scope="row">{item.name}</th><td><VatPrice net={item.net} rate={rate} /></td>
            </tr>)}</tbody>
          </table>
          <a href={editHref}>Abonelik seçimini düzenle</a>
        </section>
        <section className={styles.quote} aria-labelledby="checkout-totals-heading">
          <h2 id="checkout-totals-heading">Ödenecek tutar</h2>
          <dl className={styles.checkoutTotals}>
            <div><dt>Dolar tutarı (KDV hariç)</dt><dd>{formatUsd(netUsd)}</dd></div>
            <div><dt>KDV hariç ara toplam</dt><dd>{formatSubscriptionPrice(total.net)}</dd></div>
            <div><dt>KDV (%{vatRate})</dt><dd>{formatSubscriptionPrice(total.vat)}</dd></div>
            <div className={styles.grandTotal}><dt>KDV dahil toplam</dt><dd>{formatSubscriptionPrice(total.gross)}</dd></div>
          </dl>
          <RateNote rate={rate} />
          <p className={styles.quoteNotes}>TL tutarı, başvurunuzu gönderdiğiniz andaki kurla kesinleşir ve ödeme ekranında gösterilir.</p>
          <form className={styles.consentForm} method="get" action="/register">
            <input type="hidden" name="plan" value={selection.plan} />
            <input type="hidden" name="period" value={selection.period} />
            <input type="hidden" name="stores" value={selection.stores} />
            <input type="hidden" name="subscription" value="1" />
            {selection.modules.map(id => <input key={id} type="hidden" name="module" value={id} />)}
            <label className={styles.consent}><input type="checkbox" name="onay" value="1" required />
              <span>Ödeme özetini ve bugünkü kurla KDV dahil {formatSubscriptionPrice(total.gross)} tutarı onaylıyorum.</span></label>
            <label className={styles.consent}><input type="checkbox" name="kvkk" value="1" required />
              <span><a href="/kvkk" target="_blank" rel="noopener">KVKK Aydınlatma Metni</a>’ni okudum, kabul ediyorum.</span></label>
            <button className={styles.checkoutAction} type="submit">Onayla ve başvuruya geç</button>
          </form>
          <p className={styles.quoteNotes}>Erişim, ödeme doğrulandıktan sonra açılır.</p>
        </section>
      </div>
    </main>
  </div>;
}
