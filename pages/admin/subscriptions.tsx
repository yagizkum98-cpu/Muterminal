import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { getSession } from '../../server/application';
import { query } from '../../server/database';
import { mayManagePaidSubscriptions } from '../../server/subscription-access';
import { financeReport, listSubscriptionOrders } from '../../server/subscriptions';
import { listContactMessages } from '../../server/contact';
import { usdRate } from '../../server/exchange-rate';
import { RateNote } from '../../components/VatPrice';
import { cardProviders, getPaymentSettings, liveRevenue } from '../../server/payments';
import { paymentMethods } from '../../lib/payment-methods';
import { formatSubscriptionPrice, subscriptionAddOns, subscriptionPlans, trial, type UsdRate } from '../../lib/subscription-catalog';
import { billingPeriods, maxSubscriptionStores, quoteKurus, type SubscriptionSelection } from '../../lib/subscription-selection';
import pricing from '../../components/Pricing.module.css';
import styles from '../../components/SuperAdmin.module.css';

type Application = { type: 'trial' | 'enterprise'; company: string; email: string; createdAt: string };
type Order = Awaited<ReturnType<typeof listSubscriptionOrders>>[number];
type Finance = Awaited<ReturnType<typeof financeReport>>;
type Message = Awaited<ReturnType<typeof listContactMessages>>[number];
type Live = Awaited<ReturnType<typeof liveRevenue>>;
type Settings = Awaited<ReturnType<typeof getPaymentSettings>>;
type Props = { usd: UsdRate; applications: Application[]; orders: Order[]; finance: Finance; messages: Message[]; live: Live;
  settings: Settings; providers: { id: 'paytr' | 'iyzico'; name: string; configured: boolean }[] };

export const getServerSideProps: GetServerSideProps<Props> = async ({ req, res, query: params }) => {
  res.setHeader('Cache-Control', 'no-store');
  const session = await getSession(req, 'admin');
  if (!session) return { redirect: { destination: '/super-admin', permanent: false } };
  if (!mayManagePaidSubscriptions(session)) return { notFound: true };
  const thisYear = new Date().getFullYear();
  const requested = typeof params.yil === 'string' && /^\d{4}$/.test(params.yil) ? Number(params.yil) : thisYear;
  const year = Math.min(thisYear + 1, Math.max(2020, requested));
  const [orders, rows, finance, messages, live, settings, usd] = await Promise.all([
    listSubscriptionOrders(),
    query<Omit<Application, 'createdAt'> & { createdAt: Date }>(`SELECT type, company, email, created_at AS "createdAt"
      FROM subscription_requests ORDER BY created_at DESC, type, email LIMIT 100`).then(result => result.rows),
    financeReport(year),
    listContactMessages(),
    liveRevenue(),
    getPaymentSettings(),
    usdRate(),
  ]);
  const providers = (Object.keys(cardProviders) as ('paytr' | 'iyzico')[])
    .map(id => ({ id, name: cardProviders[id].name, configured: cardProviders[id].configured() }));
  return { props: { usd, orders, finance, messages, live, settings, providers,
    applications: rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString() })) } };
};

const dateTime = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
const dateOnly = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeZone: 'Europe/Istanbul' });
const monthNames = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const money = (kurus: number) => formatSubscriptionPrice(kurus / 100);
const planName = (id: string) => subscriptionPlans.find(plan => plan.id === id)?.name ?? id;
/** A request keeps the TL amount the customer was shown; a plain renewal uses today's rate. */
const expectedKurus = (order: Order, usd: UsdRate) => !order.approvedAt ? order.amountKurus
  : order.requestedSelection ? order.requestedKurus ?? quoteKurus(order.requestedSelection, usd) : quoteKurus(order.selection, usd);

async function post(path: string, body: Record<string, unknown>) {
  const response = await fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-muterminal-panel': 'admin' }, body: JSON.stringify(body),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error ?? 'İşlem tamamlanamadı.');
  }
  window.location.reload();
}

/** A form that posts one super admin action and reloads the page when it succeeds. */
function ActionForm({ path, body, submit, children, confirm, tone }: {
  path: string; body: (fields: FormData) => Record<string, unknown>; submit: string; children?: ReactNode;
  confirm?: string; tone?: 'danger';
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    setError('');
    try {
      await post(path, body(new FormData(event.currentTarget)));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'İşlem tamamlanamadı.');
      setBusy(false);
    }
  }
  return <form onSubmit={send} className={styles.action}>
    {children}
    <button disabled={busy} data-tone={tone}>{busy ? 'Kaydediliyor…' : submit}</button>
    {error && <p className={styles.error} role="alert">{error}</p>}
  </form>;
}

function selectionText(selection: SubscriptionSelection) {
  const modules = selection.modules.length ? ` · ${selection.modules.length} ek modül` : '';
  return `${planName(selection.plan)} · ${billingPeriods[selection.period]} · ${selection.stores} mağaza${modules}`;
}

function PackageForm({ order }: { order: Order }) {
  return <ActionForm path="/api/admin/subscription-orders/package" submit="Paketi kaydet" body={fields => ({
    id: order.id, plan: fields.get('plan'), period: fields.get('period'), stores: Number(fields.get('stores')),
    seats: Number(fields.get('seats')), modules: fields.getAll('modules'),
  })}>
    <div className={styles.fields}>
      <label>Paket<select name="plan" defaultValue={order.selection.plan}>
        {subscriptionPlans.map(plan => <option key={plan.id} value={plan.id}>{plan.name} · {plan.seats} kullanıcı</option>)}
      </select></label>
      <label>Ödeme dönemi<select name="period" defaultValue={order.selection.period}>
        <option value="monthly">Aylık</option><option value="annual">Yıllık</option>
      </select></label>
      <label>Mağaza sayısı<input name="stores" type="number" min={order.approvedAt ? order.selection.stores : 1}
        max={maxSubscriptionStores} defaultValue={order.selection.stores} required /></label>
      <label>Mağaza başına kullanıcı<input name="seats" type="number" min="1" max="500" defaultValue={order.seats} required /></label>
    </div>
    <fieldset className={styles.modules}>
      <legend>Ek modüller</legend>
      {subscriptionAddOns.map(module => <label key={module.id}>
        <input type="checkbox" name="modules" value={module.id} defaultChecked={order.selection.modules.includes(module.id)} /> {module.name}
      </label>)}
    </fieldset>
  </ActionForm>;
}

function PaymentForm({ order, path, usd }: { order: Order; path: string; usd: UsdRate }) {
  const selection = order.requestedSelection ?? order.selection;
  const amount = expectedKurus(order, usd);
  return <ActionForm path={path} submit={order.approvedAt ? 'Ödemeyi kaydet ve süreyi uzat' : 'Ödemeyi doğrula ve paketi aç'}
    body={fields => ({ id: order.id, method: fields.get('method'), reference: fields.get('reference'), amount: fields.get('amount'), confirmed: fields.has('verified') })}>
    <p className={styles.hint}>Beklenen tutar: <strong>{money(amount)}</strong> (KDV dahil) · {selectionText(selection)}
      {order.approvedAt && !order.requestedSelection && ' · Bugünkü kurla hesaplandı; kur farkı için %5’e kadar farklı tutar girilebilir.'}</p>
    <div className={styles.fields}>
      <label>Ödeme yöntemi<select name="method" defaultValue="bank_transfer">
        {Object.entries(paymentMethods).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      <label>Ödeme referansı<input name="reference" minLength={3} maxLength={100} required /></label>
      <label>Doğrulanan tutar (TL)<input name="amount" inputMode="decimal" defaultValue={(amount / 100).toFixed(2)} required /></label>
    </div>
    <label className={styles.check}><input type="checkbox" name="verified" required /> Banka veya sağlayıcı ödeme kaydını doğruladım.</label>
  </ActionForm>;
}

function status(order: Order) {
  if (!order.approvedAt) return { label: order.kind === 'trial' ? 'Deneme onayı bekliyor' : 'Ödeme onayı bekliyor', tone: 'pending' };
  if (!order.active) return { label: order.kind === 'trial' ? 'Deneme bitti' : 'Süresi doldu', tone: 'expired' };
  return { label: order.kind === 'trial' ? 'Ücretsiz deneme' : 'Ücretli', tone: order.kind === 'trial' ? 'trial' : 'paid' };
}

function OrderCard({ order, usd }: { order: Order; usd: UsdRate }) {
  const state = status(order);
  return <li className={styles.order}>
    <div className={styles.orderHeading}>
      <div>
        <h3>{order.company}</h3>
        <p>{order.managerName} · {order.email}</p>
      </div>
      <span className={styles.badge} data-tone={state.tone}>{state.label}</span>
    </div>
    <dl className={styles.facts}>
      <div><dt>Paket</dt><dd>{selectionText(order.selection)}</dd></div>
      <div><dt>Kullanıcı</dt><dd>{order.activeUsers} / {order.seats} mağaza başına</dd></div>
      <div><dt>Dönem tutarı</dt><dd>{money(order.amountKurus)} <small>KDV dahil</small></dd></div>
      <div><dt>{order.approvedAt ? 'Erişim bitişi' : 'Başvuru'}</dt><dd>{order.approvedAt
        ? order.expiresAt && <time dateTime={order.expiresAt}>{dateTime.format(new Date(order.expiresAt))}</time>
        : <time dateTime={order.createdAt}>{dateTime.format(new Date(order.createdAt))}</time>}</dd></div>
      <div><dt>Toplam tahsilat</dt><dd>{money(order.paidKurus)}</dd></div>
    </dl>
    {order.paymentNotice && <p className={styles.request}>
      Müşteri havale/EFT bildirdi: <strong>{order.paymentNotice.payerName}</strong> ·{' '}
      <time dateTime={order.paymentNotice.notifiedAt}>{dateTime.format(new Date(order.paymentNotice.notifiedAt))}</time>
      {order.paymentNotice.note && <> · {order.paymentNotice.note}</>}. Ödeme kodu <code>MT-{order.id.slice(0, 8).toUpperCase()}</code>.
    </p>}
    {order.requestedSelection && <p className={styles.request}>
      Paket talebi: <strong>{selectionText(order.requestedSelection)}</strong> · {money(expectedKurus(order, usd))} KDV dahil.
      Ödeme kaydedildiğinde uygulanır.
    </p>}
    {!order.approvedAt && order.kind === 'trial' && <ActionForm path="/api/admin/subscription-orders/trial"
      submit={`${trial.days} günlük denemeyi başlat`} body={() => ({ id: order.id })} />}
    {!order.approvedAt && order.kind === 'paid' && <PaymentForm order={order} usd={usd} path="/api/admin/subscription-orders/approve" />}
    {order.approvedAt && order.requestedSelection && <PaymentForm order={order} usd={usd} path="/api/admin/subscription-orders/payment" />}
    <details className={styles.more}>
      <summary>Paket ve süre işlemleri</summary>
      <h4>Paketi ayarla</h4>
      <PackageForm order={order} />
      {order.approvedAt && <>
        {!order.requestedSelection && <><h4>Ödeme kaydet</h4><PaymentForm order={order} usd={usd} path="/api/admin/subscription-orders/payment" /></>}
        <h4>Süreyi uzat</h4>
        <ActionForm path="/api/admin/subscription-orders/extend" submit="Süreyi uzat"
          body={fields => ({ id: order.id, days: Number(fields.get('days')) })}>
          <div className={styles.fields}><label>Gün<input name="days" type="number" min="1" max="366" defaultValue={order.kind === 'trial' ? 15 : 30} required /></label></div>
        </ActionForm>
        {order.active && <><h4>Erişimi durdur</h4>
          <ActionForm path="/api/admin/subscription-orders/suspend" submit="Askıya al" tone="danger"
            confirm={`${order.company} erişimi hemen kapatılsın mı?`} body={() => ({ id: order.id })} /></>}
      </>}
    </details>
  </li>;
}

function FinanceSection({ finance }: { finance: Finance }) {
  const totals = finance.months.reduce((sum, month) => ({
    gross: sum.gross + month.gross, vat: sum.vat + month.vat, net: sum.net + month.net,
    expense: sum.expense + month.expense, profit: sum.profit + month.profit,
  }), { gross: 0, vat: 0, net: 0, expense: 0, profit: 0 });
  return <section id="gelir-gider" className={styles.section} aria-labelledby="finance-title">
    <div className={styles.sectionHeading}>
      <h2 id="finance-title">Gelir - gider analizi</h2>
      <nav className={styles.years} aria-label="Yıl">
        <a href={`?yil=${finance.year - 1}#gelir-gider`}>‹ {finance.year - 1}</a>
        <strong>{finance.year}</strong>
        <a href={`?yil=${finance.year + 1}#gelir-gider`}>{finance.year + 1} ›</a>
      </nav>
    </div>
    <dl className={styles.summary}>
      <div><dt>Yıllık net gelir</dt><dd>{money(totals.net)}</dd></div>
      <div><dt>Yıllık gider</dt><dd>{money(totals.expense)}</dd></div>
      <div><dt>Yıllık kâr / zarar</dt><dd data-negative={totals.profit < 0 || undefined}>{money(totals.profit)}</dd></div>
      <div><dt>Aylık tekrarlayan gelir</dt><dd>{money(finance.status.mrr)} <small>KDV dahil</small></dd></div>
    </dl>
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead><tr><th scope="col">Ay</th><th scope="col">Tahsilat (KDV dahil)</th><th scope="col">KDV</th><th scope="col">Net gelir</th><th scope="col">Gider</th><th scope="col">Kâr / zarar</th></tr></thead>
        <tbody>{finance.months.map(month => <tr key={month.month}>
          <th scope="row">{monthNames[month.month - 1]}</th><td>{money(month.gross)}</td><td>{money(month.vat)}</td>
          <td>{money(month.net)}</td><td>{money(month.expense)}</td><td data-negative={month.profit < 0 || undefined}>{money(month.profit)}</td>
        </tr>)}</tbody>
        <tfoot><tr><th scope="row">Toplam</th><td>{money(totals.gross)}</td><td>{money(totals.vat)}</td><td>{money(totals.net)}</td>
          <td>{money(totals.expense)}</td><td data-negative={totals.profit < 0 || undefined}>{money(totals.profit)}</td></tr></tfoot>
      </table>
    </div>
    <p className={styles.hint}>Gelir, kaydedilen ödemelerden hesaplanır; net gelir KDV (%20) düşülmüş tutardır. Kâr = net gelir − gider.</p>
    <div className={styles.expenseLayout}>
      <div>
        <h3>Gider ekle</h3>
        <ActionForm path="/api/admin/expenses" submit="Gideri kaydet" body={fields => ({
          spentOn: fields.get('spentOn'), category: fields.get('category'), description: fields.get('description'), amount: fields.get('amount'),
        })}>
          <div className={styles.fields}>
            <label>Tarih<input name="spentOn" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></label>
            <label>Kategori<input name="category" list="expense-categories" maxLength={60} required /></label>
            <label>Açıklama<input name="description" maxLength={200} required /></label>
            <label>Tutar (TL)<input name="amount" inputMode="decimal" required /></label>
          </div>
          <datalist id="expense-categories">
            {['Sunucu ve altyapı', 'Yazılım lisansları', 'Personel', 'Pazarlama', 'Ödeme komisyonu', 'Ofis', 'Diğer'].map(item => <option key={item} value={item} />)}
          </datalist>
        </ActionForm>
      </div>
      <div>
        <h3>{finance.year} giderleri</h3>
        {finance.expenses.length ? <ul className={styles.expenses}>{finance.expenses.map(expense => <li key={expense.id}>
          <div><strong>{expense.category}</strong> · {expense.description}<br />
            <small>{dateOnly.format(new Date(expense.spentOn))}</small></div>
          <span>{money(expense.amountKurus)}</span>
          <ActionForm path="/api/admin/expenses/delete" submit="Sil" tone="danger" confirm="Gider kaydı silinsin mi?" body={() => ({ id: expense.id })} />
        </li>)}</ul> : <p className={styles.hint}>Bu yıl için gider kaydı yok.</p>}
      </div>
    </div>
  </section>;
}

/** Revenue refreshed every 30 seconds from recorded payments. */
function LiveRevenue({ initial }: { initial: Live }) {
  const [live, setLive] = useState(initial);
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      fetch('/api/admin/finance/live', { headers: { 'x-muterminal-panel': 'admin' } })
        .then(response => response.ok ? response.json() : Promise.reject(new Error()))
        .then((next: Live) => { setLive(next); setStale(false); }).catch(() => setStale(true));
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return <section id="canli-gelir" className={styles.section} aria-labelledby="live-title">
    <div className={styles.sectionHeading}>
      <h2 id="live-title"><span className={styles.liveDot} aria-hidden="true" />Canlı gelir</h2>
      <p className={styles.hint} role="status">{stale ? 'Bağlantı kurulamadı, son veriler gösteriliyor' : 'Güncellendi'}{' '}
        <time dateTime={live.updatedAt}>{dateTime.format(new Date(live.updatedAt))}</time></p>
    </div>
    <dl className={styles.summary}>
      <div><dt>Bugün</dt><dd>{money(live.today)}</dd></div>
      <div><dt>Bu ay</dt><dd>{money(live.month)}</dd></div>
      <div><dt>Bu yıl</dt><dd>{money(live.year)}</dd></div>
      <div><dt>Doğrulama bekleyen bildirim</dt><dd>{live.waitingNotices}</dd></div>
    </dl>
    <p className={styles.hint}>Tutarlar KDV dahil tahsilatlardır.{live.methods.length > 0 && ' Bu ay: '}
      {live.methods.map(method => `${method.label} ${money(method.kurus)}`).join(' · ')}</p>
    {live.recent.length ? <div className={styles.scroll}><table className={styles.table}>
      <thead><tr><th scope="col">Tarih</th><th scope="col">Firma</th><th scope="col">Yöntem</th><th scope="col">Hesap (IBAN)</th><th scope="col">Tutar</th></tr></thead>
      <tbody>{live.recent.map(payment => <tr key={payment.id}>
        <th scope="row">{dateTime.format(new Date(payment.paidAt))}</th><td>{payment.company}</td><td>{payment.label}</td>
        <td>{payment.accountIban ? formatIbanText(payment.accountIban) : '—'}</td><td>{money(payment.amountKurus)}</td>
      </tr>)}</tbody>
    </table></div> : <p className={styles.hint}>Henüz tahsilat kaydı yok.</p>}
  </section>;
}

const formatIbanText = (iban: string) => iban.replace(/(.{4})/g, '$1 ').trim();

function PaymentSettingsSection({ settings, providers }: { settings: Settings; providers: Props['providers'] }) {
  return <section id="odeme-ayarlari" className={styles.section} aria-labelledby="payment-settings-title">
    <h2 id="payment-settings-title">Ödeme ayarları</h2>
    <p className={styles.hint}>Müşteriler ödeme ekranında bu hesabı görür; kaydedilen havale/EFT tahsilatları bu IBAN'a bağlanır.</p>
    <ActionForm path="/api/admin/payment-settings" submit="Ödeme ayarlarını kaydet" body={fields => ({
      bankName: fields.get('bankName'), accountHolder: fields.get('accountHolder'), iban: fields.get('iban'),
      methods: { bank_transfer: fields.has('bank_transfer'), paytr: fields.has('paytr'), iyzico: fields.has('iyzico') },
    })}>
      <div className={styles.fields}>
        <label>Banka adı<input name="bankName" maxLength={100} defaultValue={settings.bankName} /></label>
        <label>Hesap sahibi<input name="accountHolder" maxLength={150} defaultValue={settings.accountHolder} /></label>
        <label>IBAN<input name="iban" maxLength={40} defaultValue={settings.iban ? formatIbanText(settings.iban) : ''}
          placeholder="TR00 0000 0000 0000 0000 0000 00" autoComplete="off" spellCheck={false} /></label>
      </div>
      <fieldset className={styles.modules}>
        <legend>Müşteriye sunulan ödeme yöntemleri</legend>
        <label><input type="checkbox" name="bank_transfer" defaultChecked={settings.methods.bank_transfer} /> Havale / EFT</label>
        {providers.map(provider => <label key={provider.id}>
          <input type="checkbox" name={provider.id} defaultChecked={settings.methods[provider.id]} /> Kredi kartı · {provider.name}
          <small>{provider.configured ? 'API anahtarları tanımlı' : 'Anlaşma sonrası API anahtarları tanımlanınca açılır'}</small>
        </label>)}
      </fieldset>
    </ActionForm>
  </section>;
}

function MessagesSection({ messages }: { messages: Message[] }) {
  return <section id="gorusme-talepleri" className={styles.section} aria-labelledby="messages-title">
    <h2 id="messages-title">Görüşme talepleri</h2>
    {messages.length ? <ul className={styles.orders}>{messages.map(message => <li key={message.id} className={styles.order}
      data-read={message.readAt ? 'true' : undefined}>
      <div className={styles.orderHeading}>
        <div>
          <h3>{message.name}</h3>
          <p><a href={`mailto:${message.email}`}>{message.email}</a>{message.phone && <> · <a href={`tel:${message.phone.replace(/[^+0-9]/g, '')}`}>{message.phone}</a></>}</p>
        </div>
        <span className={styles.badge} data-tone={message.readAt ? undefined : 'pending'}>{message.readAt ? 'Okundu' : 'Yeni'}</span>
      </div>
      <p className={styles.hint}><strong>{message.topic}</strong> · <time dateTime={message.createdAt}>{dateTime.format(new Date(message.createdAt))}</time></p>
      <p className={styles.message}>{message.message}</p>
      <div className={styles.inlineActions}>
        <ActionForm path="/api/admin/contact-messages/read" submit={message.readAt ? 'Okunmadı işaretle' : 'Okundu işaretle'}
          body={() => ({ id: message.id, read: !message.readAt })} />
        <ActionForm path="/api/admin/contact-messages/delete" submit="Sil" tone="danger" confirm="Mesaj silinsin mi?"
          body={() => ({ id: message.id })} />
      </div>
    </li>)}</ul> : <p className={styles.hint}>Henüz görüşme talebi yok.</p>}
  </section>;
}

export default function SuperAdmin({ usd, applications, orders, finance, messages, live, settings, providers }: Props) {
  const unread = messages.filter(message => !message.readAt).length;
  const pending = orders.filter(order => !order.approvedAt || order.requestedSelection);
  const members = orders.filter(order => order.approvedAt && !order.requestedSelection);
  const { status: counts } = finance;
  return <div className={pricing.page}>
    <Head><title>Süper admin paneli | MuTerminal</title><meta name="robots" content="noindex" /></Head>
    <header className={`${pricing.top} ${styles.top}`}>
      <a href="/admin" className={pricing.brand}><img src="/muterminal-barcode-mark.svg" width="48" height="32" alt="" />Süper admin</a>
      <nav aria-label="Bölümler" className={styles.sections}>
        <a href="#onaylar">Onaylar{pending.length > 0 && <span className={styles.count}>{pending.length}</span>}</a>
        <a href="#uyeler">Üyeler</a>
        <a href="#canli-gelir">Canlı gelir</a>
        <a href="#gelir-gider">Gelir - gider</a>
        <a href="#odeme-ayarlari">Ödeme ayarları</a>
        <a href="#gorusme-talepleri">Görüşme talepleri{unread > 0 && <span className={styles.count}>{unread}</span>}</a>
        <a href="#basvurular">Başvurular</a>
      </nav>
    </header>
    <main className={`${pricing.content} ${styles.main}`}>
      <section className={styles.section} aria-labelledby="overview-title">
        <h1 id="overview-title">Süper admin paneli</h1>
        <dl className={styles.summary}>
          <div><dt>Aktif ücretli üye</dt><dd>{counts.paid}</dd></div>
          <div><dt>Aktif deneme</dt><dd>{counts.trials}</dd></div>
          <div><dt>Süresi dolan</dt><dd>{counts.expired}</dd></div>
          <div><dt>Onay bekleyen</dt><dd>{counts.pending}</dd></div>
          <div><dt>Yeni görüşme talebi</dt><dd>{unread}</dd></div>
        </dl>
        <h2 className={styles.subheading}>Panelleri kontrol et</h2>
        <nav className={styles.panels} aria-label="Paneller">
          <a href="/admin">Admin paneli</a><a href="/manager">Yönetici paneli</a><a href="/staff">Personel paneli</a>
          <a href="/magaza-operasyonlari?panel=admin">Mağaza operasyonları</a><a href="/trace">MU TRACE</a>
          <a href="/trace?panel=depo">Depo paneli</a><a href="/pricing">Fiyatlandırma</a>
        </nav>
        <p className={styles.hint}>Ücretli paketler ödeme doğrulandıktan sonra açılır. Deneme başvuruları ödeme olmadan {trial.days} gün için açılır;
          süre uzatma ve paket genişletme süper admin takdirindedir. Paketi olmayan hesaplar giriş yaparken fiyatlandırma sayfasına yönlendirilir.</p>
      </section>
      <section id="onaylar" className={styles.section} aria-labelledby="approvals-title">
        <h2 id="approvals-title">Onay bekleyenler</h2>
        <RateNote rate={usd} />
        {pending.length ? <ul className={styles.orders}>{pending.map(order => <OrderCard key={order.id} order={order} usd={usd} />)}</ul>
          : <p className={styles.hint}>Onay bekleyen başvuru veya paket talebi yok.</p>}
      </section>
      <section id="uyeler" className={styles.section} aria-labelledby="members-title">
        <h2 id="members-title">Üyeler ve paketler</h2>
        {members.length ? <ul className={styles.orders}>{members.map(order => <OrderCard key={order.id} order={order} usd={usd} />)}</ul>
          : <p className={styles.hint}>Henüz açılmış üyelik yok.</p>}
      </section>
      <LiveRevenue initial={live} />
      <FinanceSection finance={finance} />
      <PaymentSettingsSection settings={settings} providers={providers} />
      <MessagesSection messages={messages} />
      <section id="basvurular" className={styles.section} aria-labelledby="applications-title">
        <h2 id="applications-title">Kurumsal teklif ve eski deneme başvuruları</h2>
        {applications.length ? <ul className={pricing.requests}>{applications.map(application => <li key={`${application.type}:${application.email}`}>
          <strong>{application.company}</strong> · {application.type === 'trial' ? 'Ücretsiz deneme (eski form)' : 'Kurumsal teklif'}
          <div>{application.email} · <time dateTime={application.createdAt}>{dateTime.format(new Date(application.createdAt))}</time></div>
        </li>)}</ul> : <p className={styles.hint}>Başvuru yok.</p>}
      </section>
    </main>
  </div>;
}
