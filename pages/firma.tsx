import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import { useState, type FormEvent, type ReactNode } from 'react';
import ChangePassword from '../components/ChangePassword';
import { branchKinds } from '../lib/branch-kinds';
import { subscriptionPlans } from '../lib/subscription-catalog';
import { billingPeriods, subscriptionSelectionHref } from '../lib/subscription-selection';
import { getSession } from '../server/application';
import { companyOverview } from '../server/company';
import styles from '../components/Company.module.css';

type Overview = Awaited<ReturnType<typeof companyOverview>>;
type Props = { overview: Overview; email: string; displayName: string };

export const getServerSideProps: GetServerSideProps<Props> = async ({ req, res }) => {
  res.setHeader('Cache-Control', 'no-store');
  const session = await getSession(req);
  if (!session) return { redirect: { destination: '/?panel=admin#admin-giris', permanent: false } };
  if (session.role !== 'company' || !session.subscription) {
    return { redirect: { destination: session.role === 'trace' ? '/trace' : `/${session.role}`, permanent: false } };
  }
  return { props: { overview: await companyOverview(session.subscription.tenantId), email: session.email,
    displayName: session.displayName ?? session.email } };
};

const date = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeZone: 'Europe/Istanbul' });

function Action({ path, body, submit, children, tone, confirm }: {
  path: string; body: (fields: FormData) => Record<string, unknown>; submit: string; children?: ReactNode;
  tone?: 'quiet' | 'danger'; confirm?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    setError('');
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body(new FormData(event.currentTarget))) }).catch(() => null);
    if (response?.ok) return window.location.reload();
    const result = await response?.json().catch(() => ({})) ?? {};
    setError(result.error ?? 'İşlem tamamlanamadı.');
    setBusy(false);
  }
  return <form className={styles.action} onSubmit={send}>
    {children}
    <button disabled={busy} data-tone={tone}>{busy ? 'Kaydediliyor…' : submit}</button>
    {error && <p className={styles.error} role="alert">{error}</p>}
  </form>;
}

export default function CompanyPanel({ overview, email, displayName }: Props) {
  const plan = subscriptionPlans.find(option => option.id === overview.plan);
  const upgrade = subscriptionSelectionHref('/pricing', { plan: overview.plan, period: overview.period,
    stores: overview.stores, modules: overview.modules }) + '#paketler';
  return <>
    <Head><title>{`${overview.company} | Firma paneli | MuTerminal`}</title><link rel="stylesheet" href="/panel.css" /></Head>
    <header className="admin-header">
      <div className="header-inner">
        <h1 className="panel-brand"><img src="/muterminal-barcode-mark.svg" width="56" height="38" alt="" /><span>MuTerminal <b>FİRMA</b></span></h1>
        <div className="panel-identity"><p id="panel-role">Firma admini</p><p>{displayName} · {email}</p></div>
        <div className="actions header-actions">
          <details className="header-settings">
            <summary>Hesap ayarları</summary>
            <div className="settings-popover"><ChangePassword signIn="/?panel=admin&password=changed#admin-giris" /></div>
          </details>
          <a href="/admin/academy">Akademi</a>
          <form method="post" action="/admin/logout"><button type="submit" className="secondary">Oturumu kapat</button></form>
        </div>
      </div>
    </header>
    <main className={styles.main}>
      <section className={styles.hero} aria-labelledby="company-title">
        <div>
          <p className={styles.kicker}>Firma paneli</p>
          <h2 id="company-title">{overview.company}</h2>
          <p>{plan?.name} · {billingPeriods[overview.period]} · {overview.stores} mağaza · şube başına {overview.seats} kullanıcı
            {overview.expiresAt && <> · {overview.trial ? 'Deneme bitişi' : 'Paket bitişi'} {date.format(new Date(overview.expiresAt))}</>}</p>
        </div>
        <a className={styles.heroAction} href={upgrade}>Paketi yükselt veya mağaza ekle</a>
      </section>
      <ol className={styles.flow} aria-label="Yetki yapısı">
        <li><strong>Firma admini</strong><span>Paketi yönetir, şubeleri ve yöneticileri tanımlar.</span></li>
        <li><strong>Şube yöneticisi</strong><span>Yalnızca kendi şubesini görür, personelini tanımlar.</span></li>
        <li><strong>Personel</strong><span>Kendi şubesinde çalışır, yalnızca yöneticisine bilgi gönderir.</span></li>
      </ol>
      <p className={styles.note}>Ücret, paket fiyatının mağaza sayısıyla çarpımıdır. Daha fazla şube için paketinizi yükseltin;
        yeni şubeler ödeme doğrulandığında burada açılır.</p>
      <div className={styles.branches}>
        {overview.branches.map((branch, index) => <section key={branch.id} className={styles.branch} aria-labelledby={`branch-${index}`}>
          <header className={styles.branchHeading}>
            <div>
              <p className={styles.kicker}>{branch.kind}{branch.code && ` · ${branch.code}`}{branch.city && ` · ${branch.city}`}</p>
              <h3 id={`branch-${index}`}>{branch.name}</h3>
            </div>
            <span className={styles.seats} data-full={branch.activeUsers >= overview.seats || undefined}>
              {branch.activeUsers} / {overview.seats} kullanıcı
            </span>
          </header>
          <details className={styles.details}>
            <summary>Şube bilgilerini düzenle</summary>
            <Action path="/api/company/branches" submit="Şubeyi kaydet" body={fields => ({ storeId: branch.id,
              name: fields.get('name'), code: fields.get('code'), kind: fields.get('kind'), city: fields.get('city') })}>
              <div className={styles.fields}>
                <label>Şube / mağaza adı<input name="name" maxLength={100} defaultValue={branch.name} required /></label>
                <label>Mağaza kodu<input name="code" maxLength={20} pattern="[A-Za-z0-9\-]*" defaultValue={branch.code} placeholder="ör. IST-01" /></label>
                <label>Tür<select name="kind" defaultValue={branch.kind}>{branchKinds.map(kind => <option key={kind}>{kind}</option>)}</select></label>
                <label>İl<input name="city" maxLength={50} defaultValue={branch.city} /></label>
              </div>
            </Action>
          </details>
          <h4>Şube yöneticileri</h4>
          {branch.managers.length ? <ul className={styles.people}>{branch.managers.map(manager => <li key={manager.email}>
            <div><strong>{manager.displayName ?? manager.email}</strong><small>{manager.email}</small></div>
            <span className={styles.status} data-active={manager.active || undefined}>{manager.active ? 'Etkin' : 'Pasif'}</span>
            <Action path="/api/company/managers/status" submit={manager.active ? 'Pasifleştir' : 'Etkinleştir'} tone="quiet"
              confirm={manager.active ? `${manager.displayName ?? manager.email} pasifleştirilsin mi?` : undefined}
              body={() => ({ email: manager.email, active: !manager.active })} />
            <details className={styles.inline}>
              <summary>Şifre</summary>
              <Action path="/api/company/managers/password" submit="Şifreyi değiştir" body={fields => ({ email: manager.email, password: fields.get('password') })}>
                <label>Yeni şifre<input name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" required /></label>
              </Action>
            </details>
          </li>)}</ul> : <p className={styles.empty}>Bu şubeye henüz yönetici atanmadı.</p>}
          <details className={styles.details} open={branch.managers.length === 0}>
            <summary>Yönetici ekle</summary>
            <Action path="/api/company/managers" submit="Yöneticiyi oluştur" body={fields => ({ storeId: branch.id,
              displayName: fields.get('displayName'), email: fields.get('email'), password: fields.get('password') })}>
              <div className={styles.fields}>
                <label>Ad soyad<input name="displayName" maxLength={100} autoComplete="off" required /></label>
                <label>Kullanıcı adı veya e-posta<input name="email" maxLength={100} autoComplete="off" required /></label>
                <label>Başlangıç şifresi<input name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" required /></label>
              </div>
            </Action>
          </details>
          <p className={styles.note}>Personel: {branch.staff} kişi. Personeli şube yöneticisi kendi panelinden tanımlar.</p>
        </section>)}
      </div>
    </main>
  </>;
}
