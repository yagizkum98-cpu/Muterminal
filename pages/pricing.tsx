import Head from 'next/head';
import type { GetServerSideProps } from 'next';
import { useState } from 'react';
import { annualDiscount, enterpriseFeatures, formatSubscriptionPrice, subscriptionAddOns, subscriptionPlans, subscriptionTotals, trial, vatRate } from '../lib/subscription-catalog';
import { billingPeriods, maxSubscriptionStores, parseSubscriptionSelection, subscriptionSelectionHref,
  type BillingPeriod, type PlanId, type SubscriptionSelection } from '../lib/subscription-selection';
import styles from '../components/Pricing.module.css';

const initialSelection: SubscriptionSelection = { plan: 'core', period: 'monthly', stores: 1, modules: [] };

export const getServerSideProps: GetServerSideProps<{ selection: SubscriptionSelection }> = async ({ query }) =>
  ({ props: { selection: parseSubscriptionSelection(query) ?? initialSelection } });

function PeriodPrice({ monthlyRate, period }: { monthlyRate: number; period: BillingPeriod }) {
  const amount = subscriptionTotals(monthlyRate)[period];
  return <span className={styles.priceLine}>
    <span className={styles.priceLabel}>{billingPeriods[period]}</span>{' '}
    <strong className={styles.priceAmount}>{formatSubscriptionPrice(amount.net)}</strong>{' '}
    <span className={styles.priceTax}>+ {formatSubscriptionPrice(amount.vat)} KDV</span>
  </span>;
}

export default function PricingPage({ selection }: { selection: SubscriptionSelection }) {
  const [planId, setPlanId] = useState<PlanId>(selection.plan);
  const [period, setPeriod] = useState<BillingPeriod>(selection.period);
  const [stores, setStores] = useState(String(selection.stores));
  const [selected, setSelected] = useState(selection.modules);
  const plan = subscriptionPlans.find(option => option.id === planId) ?? subscriptionPlans[1];
  const quantity = Math.min(maxSubscriptionStores, Math.max(1, Math.trunc(Number(stores) || 1)));
  const checkout = subscriptionSelectionHref('/checkout', { plan: plan.id, period, stores: quantity, modules: selected });
  return <div className={`${styles.page} ${styles.pricing}`}>
    <Head><title>Abonelik paketleri | MuTerminal</title>
      <meta name="description" content="MuTerminal abonelik paketleri, ek modül kataloğu ve 30 günlük ücretsiz deneme başvurusu." /></Head>
    <header className={styles.top}>
      <a href="/" className={styles.brand}><img src="/muterminal-barcode-mark.svg" width="48" height="32" alt="" />MuTerminal</a>
      <nav aria-label="Sayfa bağlantıları"><a href="#ek-moduller">Ek modüller</a><a href="#abonelik-secimi">Abonelik seçimi</a><a href="/#admin-giris">Panel girişi</a></nav>
    </header>
    <main className={styles.content}>
      <section className={styles.intro}>
        <h1>MuTerminal abonelik paketleri</h1>
        <p>{trial.days} gün ücretsiz MuCore denemesi. {trial.stores} mağaza, {trial.seats} kullanıcı ve kartsız başvuru.</p>
        <a className={styles.primary} href="/register">Ücretsiz denemeye başvur</a>
      </section>
      <section className={styles.planSection} aria-labelledby="plans-heading">
        <header className={`${styles.sectionHeading} ${styles.planControls}`}>
          <div>
            <h2 id="plans-heading">Paketler</h2>
            <p>Mağaza başına fiyatlar. Yıllık ödemede %{annualDiscount} indirim. KDV %{vatRate}.</p>
          </div>
          <fieldset className={styles.billingToggle}>
            <legend>Ödeme dönemi</legend>
            <div className={styles.billingTrack} data-period={period}>
              {(['monthly', 'annual'] as const).map(option => <label key={option}>
                <input type="radio" name="billing-period" value={option} checked={period === option} onChange={() => setPeriod(option)} />
                <span>{billingPeriods[option]}</span>
              </label>)}
            </div>
          </fieldset>
        </header>
        <div className={styles.plans}>
          {subscriptionPlans.map(option => <article key={option.id} className={styles.card} data-selected={option.id === plan.id}>
            <div className={styles.planHeader}>
              <h3>{option.name}</h3>
              <p>{option.audience}</p>
              <p className={styles.seats}>{option.seats} kullanıcı</p>
            </div>
            <PeriodPrice monthlyRate={option.price} period={period} />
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
              <PeriodPrice monthlyRate={module.price} period={period} />
            </label>
          </li>)}</ul>
        </section>
        <section className={styles.quote} id="abonelik-secimi" aria-labelledby="quote-heading">
          <h2 id="quote-heading">Abonelik seçimi</h2>
          <label>Paket<select value={planId} onChange={event => {
            const option = subscriptionPlans.find(item => item.id === event.target.value);
            if (option) setPlanId(option.id);
          }}>
            {subscriptionPlans.map(option => <option value={option.id} key={option.id}>{option.name}</option>)}
          </select></label>
          <label>Mağaza sayısı<input type="number" min="1" max={maxSubscriptionStores} step="1" value={stores}
            onChange={event => setStores(event.target.value)} onBlur={() => setStores(String(quantity))} /></label>
          <p className={styles.quoteNotes} aria-live="polite">{billingPeriods[period]} ödeme · {selected.length} ek modül</p>
          <a href={checkout} className={styles.checkoutAction}>Ödeme özetini gör</a>
        </section>
      </div>
    </main>
  </div>;
}
