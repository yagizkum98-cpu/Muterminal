import Head from 'next/head';
import { useState } from 'react';
import { annualDiscount, enterpriseFeatures, subscriptionAddOns, subscriptionPlans, subscriptionTotals, trial, vatRate } from '../lib/subscription-catalog';
import styles from '../components/Pricing.module.css';

const price = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tryPrice = (amount: number) => `${price.format(amount)} TL`;

function PriceLines({ monthlyRate }: { monthlyRate: number }) {
  const { monthly, annual } = subscriptionTotals(monthlyRate);
  return <span className={styles.priceLines}>
    {([{ label: 'Aylık', amount: monthly }, { label: 'Yıllık', amount: annual }]).map(({ label, amount }) =>
      <span className={styles.priceLine} key={label}>
        <span className={styles.priceLabel}>{label}</span>{' '}
        <strong className={styles.priceAmount}>{tryPrice(amount.net)}</strong>{' '}
        <span className={styles.priceTax}>+ {tryPrice(amount.vat)} KDV</span>
      </span>)}
  </span>;
}

export default function PricingPage() {
  const [planId, setPlanId] = useState<string>('core');
  const [stores, setStores] = useState('1');
  const [selected, setSelected] = useState<string[]>([]);
  const plan = subscriptionPlans.find(option => option.id === planId) ?? subscriptionPlans[1];
  const quantity = Math.min(50, Math.max(1, Math.trunc(Number(stores) || 1)));
  const addOnPrice = subscriptionAddOns.filter(module => selected.includes(module.id)).reduce((total, module) => total + module.price, 0);
  const totals = subscriptionTotals(plan.price + addOnPrice, quantity);
  return <div className={`${styles.page} ${styles.pricing}`}>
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
      <section className={styles.planSection} aria-labelledby="plans-heading">
        <header className={styles.sectionHeading}>
          <h2 id="plans-heading">Paketler</h2>
          <p>Mağaza başına lansman fiyatları. Yıllık ödemede %{annualDiscount} indirim. KDV %{vatRate}.</p>
        </header>
        <div className={styles.plans}>
          {subscriptionPlans.map(option => <article key={option.id} className={styles.card} data-selected={option.id === plan.id}>
            <div className={styles.planHeader}>
              <h3>{option.name}</h3>
              <p>{option.audience}</p>
              <p className={styles.seats}>{option.seats} kullanıcı</p>
            </div>
            <PriceLines monthlyRate={option.price} />
            <ul className={styles.features}>{option.features.map(feature => <li key={feature}>{feature}</li>)}</ul>
            <button type="button" aria-pressed={option.id === plan.id} onClick={() => setPlanId(option.id)}>Teklife ekle</button>
          </article>)}
        </div>
        <article className={styles.enterprise}>
          <div className={styles.planHeader}>
            <h3>MuEnterprise</h3>
            <p>5 ve üzeri mağaza</p>
          </div>
          <ul className={styles.features}>{enterpriseFeatures.map(feature => <li key={feature}>{feature}</li>)}</ul>
          <div className={styles.enterpriseAction}>
            <strong>Özel teklif</strong>
            <a href="/register?enterprise=1">Kurumsal teklif iste</a>
          </div>
        </article>
      </section>
      <div className={styles.quoteLayout}>
        <section id="ek-moduller" aria-labelledby="addons-heading">
          <header className={styles.sectionHeading}><h2 id="addons-heading">Ek modüller</h2></header>
          <ul className={styles.addons}>{subscriptionAddOns.map(module => <li key={module.id}>
            <label className={styles.addon}>
              <input type="checkbox" checked={selected.includes(module.id)} aria-labelledby={`module-${module.id}`}
                aria-describedby={`module-${module.id}-description`} onChange={event => {
                  setSelected(previous => event.target.checked ? [...previous, module.id] : previous.filter(id => id !== module.id));
                }} />
              <span className={styles.addonDetails}>
                <strong id={`module-${module.id}`}>{module.name}</strong>{' '}
                <span id={`module-${module.id}-description`}>{module.description}</span>
              </span>{' '}
              <PriceLines monthlyRate={module.price} />
            </label>
          </li>)}</ul>
        </section>
        <section className={styles.quote} aria-labelledby="quote-heading">
          <h2 id="quote-heading">Abonelik hesaplayıcı</h2>
          <label>Paket<select value={planId} onChange={event => setPlanId(event.target.value)}>
            {subscriptionPlans.map(option => <option value={option.id} key={option.id}>{option.name}</option>)}
          </select></label>
          <label>Mağaza sayısı<input type="number" min="1" max="50" step="1" value={stores}
            onChange={event => setStores(event.target.value)} onBlur={() => setStores(String(quantity))} /></label>
          <div aria-live="polite">
            <p className={styles.quoteNotes}>Ek modüller · mağaza başına {tryPrice(addOnPrice)} / ay + KDV</p>
            {(['monthly', 'annual'] as const).map(period => <div key={period} className={styles.period}>
              <h3>{period === 'monthly' ? 'Aylık ödeme' : `Yıllık ödeme (%${annualDiscount} indirimli)`}</h3>
              <dl>
                <div><dt>KDV hariç</dt><dd>{tryPrice(totals[period].net)}</dd></div>
                <div><dt>KDV (%{vatRate})</dt><dd>{tryPrice(totals[period].vat)}</dd></div>
                <div className={styles.grandTotal}><dt>KDV dahil toplam</dt><dd>{tryPrice(totals[period].gross)}</dd></div>
              </dl>
            </div>)}
          </div>
          <p className={styles.quoteNotes}>Tutarlar teklif tahminidir.</p>
        </section>
      </div>
    </main>
  </div>;
}
