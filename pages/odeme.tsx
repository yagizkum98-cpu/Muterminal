import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import { useState } from 'react';
import { formatSubscriptionPrice, subscriptionPlans, vatRate } from '../lib/subscription-catalog';
import { billingPeriods, type SubscriptionSelection } from '../lib/subscription-selection';
import { availableMethods, formatIban, getPaymentSettings, payableOrder } from '../server/payments';
import styles from '../components/Pricing.module.css';

type Order = NonNullable<Awaited<ReturnType<typeof payableOrder>>>;
type Props = {
  order: Order;
  bank: { bankName: string; accountHolder: string; iban: string } | null;
  status: 'sent' | 'limit' | 'invalid' | null;
};

export const getServerSideProps: GetServerSideProps<Props> = async ({ query, res }) => {
  res.setHeader('Cache-Control', 'no-store');
  const order = typeof query.siparis === 'string' ? await payableOrder(query.siparis) : null;
  if (!order) return { redirect: { destination: '/pricing', permanent: false } };
  const settings = await getPaymentSettings();
  const methods = availableMethods(settings);
  const status = query.bildirim === '1' ? 'sent' : query.hata === 'limit' ? 'limit' : query.hata === 'bilgi' ? 'invalid' : null;
  return { props: { order, status, bank: methods.bankTransfer
    ? { bankName: settings.bankName, accountHolder: settings.accountHolder, iban: formatIban(settings.iban) } : null } };
};

const dateTime = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

function packageText(selection: SubscriptionSelection) {
  const plan = subscriptionPlans.find(option => option.id === selection.plan)?.name ?? selection.plan;
  const modules = selection.modules.length ? ` · ${selection.modules.length} ek modül` : '';
  return `${plan} · ${billingPeriods[selection.period]} · ${selection.stores} mağaza${modules}`;
}

function CopyValue({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return <button type="button" className={styles.copy} aria-label={`${label} kopyala`} onClick={() => {
    void navigator.clipboard?.writeText(value.replace(/\s+/g, '')).then(() => setCopied(true));
  }}>{copied ? 'Kopyalandı' : 'Kopyala'}</button>;
}

export default function Payment({ order, bank, status }: Props) {
  return <div className={`${styles.page} ${styles.pricing}`}>
    <Head><title>Ödeme | MuTerminal</title><meta name="robots" content="noindex" /></Head>
    <header className={styles.top}>
      <a href="/" className={styles.brand}><img src="/muterminal-barcode-mark.svg" width="48" height="32" alt="" />MuTerminal</a>
    </header>
    <main className={styles.content}>
      <ol className={styles.steps} aria-label="Satın alma adımları">
        <li>Paket seçimi</li><li>Ödeme özeti ve onay</li><li>Firma bilgileri</li><li aria-current="step">Ödeme</li>
      </ol>
      <header className={styles.sectionHeading}>
        <h1 className={styles.checkoutTitle}>Ödeme</h1>
        <p>{order.company} · Ödeme kodu <strong>{order.code}</strong></p>
      </header>
      {!order.due || !order.selection || !order.total ? <section className={styles.quote}>
        {order.active ? <><h2>Paketiniz açık</h2><p>Bu sipariş için bekleyen ödeme yok. Firma admini hesabınızla giriş yapabilirsiniz.</p>
          <a className={styles.checkoutAction} href="/?panel=admin#admin-giris">Firma admini girişine git</a></>
          : <><h2>Bekleyen ödeme yok</h2><p>Bu sipariş için ödeme beklenmiyor. Yeni bir paket seçebilirsiniz.</p>
            <a className={styles.checkoutAction} href="/pricing#paketler">Paketleri gör</a></>}
      </section> : <div className={styles.checkoutLayout}>
        <section className={styles.quote} aria-labelledby="payment-methods-title">
          <h2 id="payment-methods-title">Ödeme yöntemi</h2>
          {bank ? <>
            <h3 className={styles.methodTitle}>Havale / EFT</h3>
            <dl className={styles.bankDetails}>
              <div><dt>Banka</dt><dd>{bank.bankName}</dd></div>
              <div><dt>Hesap sahibi</dt><dd>{bank.accountHolder}</dd></div>
              <div><dt>IBAN</dt><dd><span className={styles.iban}>{bank.iban}</span> <CopyValue value={bank.iban} label="IBAN" /></dd></div>
              <div><dt>Açıklama</dt><dd><strong>{order.code}</strong> <CopyValue value={order.code} label="Ödeme kodu" /></dd></div>
              <div><dt>Tutar</dt><dd><strong>{formatSubscriptionPrice(order.total.gross)}</strong></dd></div>
            </dl>
            <p className={styles.quoteNotes}>Ödemenin eşleşmesi için açıklamaya <strong>{order.code}</strong> yazın.</p>
            {status === 'sent' || order.notice ? <p className={styles.success} role="status">
              Ödeme bildiriminiz alındı{order.notice && ` (${dateTime.format(new Date(order.notice.notifiedAt))})`}.
              Ödeme hesabımıza ulaştığında doğrulanır ve paketiniz açılır.
            </p> : <form className={styles.consentForm} method="post" action="/api/payment-notices">
              <input type="hidden" name="siparis" value={order.id} />
              {status === 'invalid' && <p role="alert" className={styles.alert}>Gönderen adını kontrol edin.</p>}
              {status === 'limit' && <p role="alert" className={styles.alert}>Çok fazla deneme yapıldı. Biraz sonra tekrar deneyin.</p>}
              <label>Gönderen ad soyad / firma<input name="payerName" maxLength={150} autoComplete="name" required /></label>
              <label>Not (isteğe bağlı)<input name="note" maxLength={500} /></label>
              <button className={styles.checkoutAction} type="submit">Ödemeyi yaptım, bildir</button>
            </form>}
          </> : <p>Ödeme bilgileri yakında tanımlanacak. Siparişiniz kaydedildi; ekibimiz ödeme için sizinle iletişime geçecek.</p>}
        </section>
        <section className={styles.quote} aria-labelledby="payment-total-title">
          <h2 id="payment-total-title">Ödenecek tutar</h2>
          <p>{packageText(order.selection)}</p>
          <dl className={styles.checkoutTotals}>
            <div><dt>KDV hariç ara toplam</dt><dd>{formatSubscriptionPrice(order.total.net)}</dd></div>
            <div><dt>KDV (%{vatRate})</dt><dd>{formatSubscriptionPrice(order.total.vat)}</dd></div>
            <div className={styles.grandTotal}><dt>KDV dahil toplam</dt><dd>{formatSubscriptionPrice(order.total.gross)}</dd></div>
          </dl>
          <p className={styles.quoteNotes}>TL tutarı siparişinizdeki kurla sabitlendi; kur değişse de bu sipariş için aynı kalır. Erişim, ödeme doğrulandıktan sonra açılır.</p>
        </section>
      </div>}
    </main>
  </div>;
}
