import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import LoginChallenge from '../components/LoginChallenge';
import { getSession } from '../server/application';
import { createChallenge, type IssuedChallenge } from '../server/challenge';
import { isSuperAdmin } from '../server/subscription-access';

const errors: Record<string, string> = {
  dogrulama: 'Doğrulama kodu hatalı veya süresi dolmuş. Yeni görseldeki harfleri girin.',
  bilgi: 'Kullanıcı adı veya şifre hatalı.',
  yetki: 'Bu hesap süper admin değil. Panel girişi için ana sayfayı kullanın.',
  limit: 'Çok fazla giriş denemesi yapıldı. Birkaç dakika sonra tekrar deneyin.',
};

type Props = { challenge: IssuedChallenge | null; error: string | null };

/** The super admin (for now the tester account) signs in here, separately from the panel sign-in. */
export const getServerSideProps: GetServerSideProps<Props> = async ({ req, res, query }) => {
  res.setHeader('Cache-Control', 'no-store');
  if (isSuperAdmin(await getSession(req, 'admin'))) return { redirect: { destination: '/admin/subscriptions', permanent: false } };
  let error = typeof query.giris === 'string' && Object.hasOwn(errors, query.giris) ? errors[query.giris] : null;
  let challenge: IssuedChallenge | null = null;
  try {
    challenge = await createChallenge(req);
    if (!challenge) error = errors.limit;
  } catch (problem) { console.error('Super admin challenge:', problem); }
  return { props: { challenge, error } };
};

export default function SuperAdminLogin({ challenge, error }: Props) {
  return <>
    <Head>
      <title>Süper admin girişi | MuTerminal</title>
      <meta name="robots" content="noindex, nofollow" />
      <link rel="stylesheet" href="/public.css" />
    </Head>
    <main className="hero-surface super-login">
      <section className="login-card login-content" aria-labelledby="super-title">
        <p className="login-kicker">MuTerminal · Platform</p>
        <h1 id="super-title">Süper admin girişi</h1>
        <p className="login-hint">Paketler, onaylar, ödemeler ve tüm panellerin kontrolü.</p>
        {error && <p className="login-error" role="alert">{error}</p>}
        {challenge ? <form method="post" action="/admin/login">
          <input type="hidden" name="role" value="super" />
          <label htmlFor="email">Kullanıcı adı veya e-posta</label>
          <input id="email" name="email" type="text" maxLength={100} autoComplete="username" autoCapitalize="none" spellCheck="false" required />
          <label htmlFor="password">Şifre</label>
          <input id="password" name="password" type="password" autoComplete="current-password" maxLength={128} required />
          <LoginChallenge key={challenge.id} initial={challenge} imageClassName="login-challenge" refreshHref="/super-admin" />
          <button className="button" type="submit">Giriş yap</button>
        </form> : error !== errors.limit && <p role="status">Veritabanı bağlantısı kurulamadı.</p>}
        <p className="login-switch"><a href="/">Ana sayfaya dön</a></p>
      </section>
    </main>
  </>;
}
