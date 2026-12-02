import Head from 'next/head';
import { useState } from 'react';
import { annualDiscount, enterpriseFeatures, subscriptionAddOns, subscriptionPlans, subscriptionTotal, trial } from '../lib/subscription-catalog';
import styles from '../components/Pricing.module.css';

const price = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });
const tryPrice = (amount: number) => `${price.format(amount)} TL`;

export default function PricingPage() {
  const [planId, setPlanId] = useState<string>('core');
  const [annually, setAnnually] = useState(false);
  const [stores, setStores] = useState('1');
  const [selected, setSelected] = useState<string[]>([]);
  const plan = subscriptionPlans.find(option => option.id === planId) ?? subscriptionPlans[1];
  const quantity = Math.min(50, Math.max(1, Math.trunc(Number(stores) || 1)));
  const addOnPrice = subscriptionAddOns.filter(module => selected.includes(module.id)).reduce((total, module) => total + module.price, 0);
  const total = subscriptionTotal(plan.price, addOnPrice, quantity, annually);
  return <div className={styles.page}>
    <Head><title>Abonelik paketleri | MuTerminal</title>
      <meta name="description" content="MuTerminal abonelik paketleri, ek modül kataloğu ve 30 günlük ücretsiz deneme başvurusu." /></Head>
    <header className={styles.top}>
      <a href="/" className={styles.brand}><img src="/muterminal-barcode-mark.svg" width="48" height="32" alt="" />MuTerminal</a>
      <nav aria-label="Sayfa bağlantıları"><a href="#ek-moduller">Ek modüller</a><a href="/#admin-giris">Panel girişi</a></nav>
    </header>
    <main className={styles.content}>
      <section className={styles.intro}>
        <h1>MuTerminal abonelik paketleri</h1>
        <p>{trial.days} gün ücretsiz MuCore denemesi. {trial.stores} mağaza, {trial.seats} kullanıcı ve kartsız başvuru.</p>
        <a className={styles.primary} href="/register">Ücretsiz denemeye başvur</a>
      </section>
      <section aria-labelledby="plans-heading">
        <h2 id="plans-heading">Paketler</h2>
        <p>Önerilen lansman fiyatları · mağaza başına · KDV hariç</p>
        <div className={styles.plans}>
          {subscriptionPlans.map(option => <article key={option.id} className={styles.card} data-selected={option.id === plan.id}>
            <h3>{option.name}</h3><p>{option.audience}</p>
            <p><strong>{tryPrice(option.price)}</strong> / ay</p><p>{option.seats} kullanıcı</p>
            <ul>{option.features.map(feature => <li key={feature}>{feature}</li>)}</ul>
            <button type="button" aria-pressed={option.id === plan.id} onClick={() => setPlanId(option.id)}>Teklife ekle</button>
          </article>)}
          <article className={styles.card}>
            <h3>MuEnterprise</h3><p>5 ve üzeri mağaza</p><p><strong>Özel teklif</strong></p>
            <ul>{enterpriseFeatures.map(feature => <li key={feature}>{feature}</li>)}</ul>
            <a href="/register?enterprise=1">Kurumsal teklif iste</a>
          </article>
        </div>
      </section>
      <div className={styles.quoteLayout}>
        <section id="ek-moduller" aria-labelledby="addons-heading">
          <h2 id="addons-heading">Ek modüller</h2>
          <div className={styles.addons}>{subscriptionAddOns.map(module => <label key={module.id} className={styles.addon}>
            <input type="checkbox" checked={selected.includes(module.id)} onChange={event => {
              setSelected(previous => event.target.checked ? [...previous, module.id] : previous.filter(id => id !== module.id));
            }} />
            <span><strong>{module.name}</strong><small>{module.description}</small></span>
            <span>{tryPrice(module.price)} / ay</span>
          </label>)}</div>
        </section>
        <section className={styles.quote} aria-labelledby="quote-heading">
          <h2 id="quote-heading">Abonelik hesaplayıcı</h2>
          <label>Paket<select value={planId} onChange={event => setPlanId(event.target.value)}>
            {subscriptionPlans.map(option => <option value={option.id} key={option.id}>{option.name}</option>)}
          </select></label>
          <label>Faturalama<select value={annually ? 'annual' : 'monthly'} onChange={event => setAnnually(event.target.value === 'annual')}>
            <option value="monthly">Aylık</option><option value="annual">Yıllık (%{annualDiscount} indirim)</option>
          </select></label>
          <label>Mağaza sayısı<input type="number" min="1" max="50" step="1" value={stores}
            onChange={event => setStores(event.target.value)} onBlur={() => setStores(String(quantity))} /></label>
          <dl aria-live="polite">
            <div><dt>Ek modüller / mağaza</dt><dd>{tryPrice(addOnPrice)}</dd></div>
            <div><dt>Aylık karşılık</dt><dd>{tryPrice(total.monthly)}</dd></div>
            <div><dt>{annually ? 'Yıllık' : 'Aylık'} dönem toplamı</dt><dd>{tryPrice(total.billed)}</dd></div>
          </dl>
          <p>Bu tutar bir teklif tahminidir. KDV hariçtir.</p>
        </section>
      </div>
    </main>
  </div>;
}
