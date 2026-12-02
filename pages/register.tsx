import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import LoginChallenge from '../components/LoginChallenge';
import { trial } from '../lib/subscription-catalog';
import { createChallenge, type IssuedChallenge } from '../server/challenge';
import styles from '../components/Pricing.module.css';

const errors: Record<string, string> = {
  validation: 'Firma ve e-posta bilgilerini kontrol edin.',
  verification: 'Doğrulama kodunu kontrol edin.',
  limit: 'Biraz bekleyip tekrar deneyin.',
};

type Props = { enterprise: boolean; sent: boolean; error: string | null; challenge: IssuedChallenge | null };

export const getServerSideProps: GetServerSideProps<Props> = async ({ query, req, res }) => {
  res.setHeader('Cache-Control', 'no-store');
  const sent = query.sent === '1';
  const error = typeof query.error === 'string' && Object.hasOwn(errors, query.error) ? errors[query.error] : null;
  const challenge = sent ? null : await createChallenge(req).catch(() => null);
  return { props: { enterprise: query.enterprise === '1', sent, error, challenge } };
};

export default function Register({ enterprise, sent, error, challenge }: Props) {
  const title = enterprise ? 'MuEnterprise teklif talebi' : '30 günlük ücretsiz deneme başvurusu';
  return <div className={styles.page}>
    <Head><title>{`${title} | MuTerminal`}</title></Head>
    <header className={styles.top}><a href="/pricing" className={styles.brand}>
      <img src="/muterminal-barcode-mark.svg" width="48" height="32" alt="" />Paketlere dön
    </a></header>
    <main className={styles.content}>
      <section className={styles.form}>
        <h1>{title}</h1>
        {sent ? <p role="status">Başvurunuz kaydedildi. MuTerminal ekibi e-posta adresiniz üzerinden sizinle iletişime geçebilir.</p> : <>
          {!enterprise && <p>MuCore denemesi {trial.stores} mağaza ve {trial.seats} kullanıcı içindir. Onaydan sonra başlar. Kart gerekmez.</p>}
          {error && <p role="alert">{error}</p>}
          {challenge ? <form method="post" action="/api/subscription-requests">
            <input type="hidden" name="type" value={enterprise ? 'enterprise' : 'trial'} />
            <label>Firma adı<input name="company" autoComplete="organization" maxLength={120} required /></label>
            <label>İş e-postası<input name="email" type="email" autoComplete="email" maxLength={160} required /></label>
            <p>Firma adı ve e-posta adresi başvurunuzu değerlendirmek ve size dönüş yapmak için kullanılır.</p>
            <LoginChallenge initial={challenge} refreshHref={enterprise ? '/register?enterprise=1' : '/register'} imageClassName={styles.challenge} />
            <div><button type="submit">Başvuruyu gönder</button></div>
          </form> : <p role="alert">Doğrulama şu anda kullanılamıyor. Biraz sonra tekrar deneyin.</p>}
        </>}
      </section>
    </main>
  </div>;
}
