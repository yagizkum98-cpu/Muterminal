import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import LoginChallenge from '../components/LoginChallenge';
import { trial } from '../lib/subscription-catalog';
import { billingPeriods, calculateSubscriptionQuote, parseSubscriptionSelection, subscriptionSelectionHref,
  type SubscriptionSelection } from '../lib/subscription-selection';
import { createChallenge, type IssuedChallenge } from '../server/challenge';
import { isSubscriptionOrderId } from '../server/subscriptions';
import styles from '../components/Pricing.module.css';
import VatPrice from '../components/VatPrice';

const errors: Record<string, string> = {
  validation: 'Firma, e-posta ve yönetici bilgilerini kontrol edin.',
  verification: 'Doğrulama kodunu kontrol edin.',
  limit: 'Biraz bekleyip tekrar deneyin.',
  existing: 'Bu e-posta için bir hesap veya abonelik başvurusu zaten var.',
};

type Props = { enterprise: boolean; sent: boolean; error: string | null; challenge: IssuedChallenge | null;
  selection: SubscriptionSelection | null; order: string | null };

export const getServerSideProps: GetServerSideProps<Props> = async ({ query, req, res }) => {
  res.setHeader('Cache-Control', 'no-store');
  const selection = query.subscription === '1' ? parseSubscriptionSelection(query) : null;
  if (query.subscription === '1' && !selection) return { redirect: { destination: '/pricing', permanent: false } };
  const sent = query.sent === '1';
  const error = typeof query.error === 'string' && Object.hasOwn(errors, query.error) ? errors[query.error] : null;
  const challenge = sent ? null : await createChallenge(req).catch(() => null);
  const order = selection && isSubscriptionOrderId(query.order) ? query.order as string : null;
  return { props: { enterprise: query.enterprise === '1', sent, error, challenge, selection, order } };
};

export default function Register({ enterprise, sent, error, challenge, selection, order }: Props) {
  const title = selection ? 'Abonelik başvurusu' : enterprise ? 'MuEnterprise teklif talebi' : '30 günlük ücretsiz deneme başvurusu';
  const quote = selection ? calculateSubscriptionQuote(selection) : null;
  const address = selection ? subscriptionSelectionHref('/register', selection) : enterprise ? '/register?enterprise=1' : '/register';
  return <div className={styles.page}>
    <Head><title>{`${title} | MuTerminal`}</title></Head>
    <header className={styles.top}><a href="/pricing" className={styles.brand}>
      <img src="/muterminal-barcode-mark.svg" width="48" height="32" alt="" />Paketlere dön
    </a></header>
    <main className={styles.content}>
      <section className={styles.form}>
        <h1>{title}</h1>
        {sent ? <div role="status">
          <p>Başvurunuz kaydedildi. MuTerminal ekibi e-posta adresiniz üzerinden sizinle iletişime geçebilir.</p>
          {order && <>
            <p>Başvuru numaranız <strong>{order}</strong></p>
            <p>Ödeme doğrulandığında yöneticiniz bu başvuruda belirlenen e-posta ve şifreyle giriş yapabilir.</p>
            <a href="/?panel=manager#admin-giris">Yönetici girişine git</a>
          </>}
        </div> : <>
          {quote && selection && <p><strong>{quote.plan.name}</strong> · {billingPeriods[selection.period]} · {selection.stores} mağaza<br />
            <VatPrice net={quote.total.net} gross={quote.total.gross} /><br />Çevrimiçi ödeme şu anda kullanılamıyor.</p>}
          {!selection && !enterprise && <p>MuCore denemesi {trial.stores} mağaza ve {trial.seats} kullanıcı içindir. Onaydan sonra başlar. Kart gerekmez.</p>}
          {error && <p role="alert">{error}</p>}
          {challenge ? <form method="post" action="/api/subscription-requests">
            <input type="hidden" name="type" value={selection ? 'subscription' : enterprise ? 'enterprise' : 'trial'} />
            {selection && <>
              <input type="hidden" name="plan" value={selection.plan} />
              <input type="hidden" name="period" value={selection.period} />
              <input type="hidden" name="stores" value={selection.stores} />
              {selection.modules.map(id => <input key={id} type="hidden" name="module" value={id} />)}
            </>}
            <label>Firma adı<input name="company" autoComplete="organization" maxLength={120} required /></label>
            <label>{selection ? 'Yönetici e-postası' : 'İş e-postası'}<input name="email" type="email" autoComplete="email" maxLength={selection ? 100 : 160} required /></label>
            {selection && <>
              <label>Yönetici adı soyadı<input name="managerName" autoComplete="name" maxLength={100} required /></label>
              <label>Yönetici şifresi<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
            </>}
            <p>Firma adı ve e-posta adresi başvurunuzu değerlendirmek ve size dönüş yapmak için kullanılır.</p>
            <LoginChallenge initial={challenge} refreshHref={address} imageClassName={styles.challenge} />
            <div><button type="submit">Başvuruyu gönder</button></div>
          </form> : <p role="alert">Doğrulama şu anda kullanılamıyor. Biraz sonra tekrar deneyin.</p>}
        </>}
      </section>
    </main>
  </div>;
}
