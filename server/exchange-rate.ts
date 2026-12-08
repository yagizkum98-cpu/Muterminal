import type { UsdRate } from '../lib/subscription-catalog';
import { query } from './database';

const source = 'https://www.tcmb.gov.tr/kurlar/today.xml';
const refreshMs = 10 * 60_000;
const retryMs = 60_000;
/** Used only until the first bulletin is stored; the package prices were converted to USD at this rate. */
const firstRate: UsdRate = { rate: 51.0205, date: '2026-12-07' };

/** Reads the USD selling rate from the bulletin of the Central Bank of Türkiye. */
export function parseBulletin(xml: string): UsdRate | null {
  const day = xml.match(/<Tarih_Date\s[^>]*\bTarih="(\d{2})\.(\d{2})\.(\d{4})"/);
  const usd = xml.match(/<Currency\s[^>]*\bKod="USD"[^>]*>([\s\S]*?)<\/Currency>/)?.[1];
  const rate = Number(usd?.match(/<ForexSelling>(\d+\.\d+)<\/ForexSelling>/)?.[1]);
  return day && rate > 0 ? { rate, date: `${day[3]}-${day[2]}-${day[1]}` } : null;
}

async function storedRate() {
  const { rows: [row] } = await query<UsdRate & { fresh: boolean }>(`SELECT rate::float8 AS rate, to_char(bulletin_date, 'YYYY-MM-DD') AS date,
    checked_at > now() - make_interval(secs => $1) AS fresh FROM exchange_rates WHERE currency = 'USD'`, [refreshMs / 1000]);
  return row;
}

async function load(): Promise<{ value: UsdRate; validMs: number }> {
  const stored = await storedRate().catch(error => { console.error('Exchange rate store:', error); return undefined; });
  const previous: UsdRate = stored ? { rate: stored.rate, date: stored.date } : firstRate;
  if (stored?.fresh) return { value: previous, validMs: retryMs };
  try {
    const response = await fetch(source, { signal: AbortSignal.timeout(4000), cache: 'no-store' });
    const latest = response.ok ? parseBulletin(await response.text()) : null;
    if (!latest) throw new Error(`unreadable bulletin (${response.status})`);
    // A broken bulletin must not reach the prices; a real move this large needs a manual check.
    if (Math.abs(latest.rate / previous.rate - 1) > 0.25) throw new Error(`rate ${latest.rate} is too far from ${previous.rate}`);
    await query(`INSERT INTO exchange_rates (currency, rate, bulletin_date) VALUES ('USD', $1, $2)
      ON CONFLICT (currency) DO UPDATE SET rate = EXCLUDED.rate, bulletin_date = EXCLUDED.bulletin_date, checked_at = now()
      WHERE exchange_rates.bulletin_date <= EXCLUDED.bulletin_date`, [latest.rate, latest.date])
      .catch(error => console.error('Exchange rate store:', error));
    return { value: latest.date < previous.date ? previous : latest, validMs: refreshMs };
  } catch (error) {
    console.error('Exchange rate:', error);
    return { value: previous, validMs: retryMs };
  }
}

let cached: { value: UsdRate; until: number } | undefined;
let loading: Promise<UsdRate> | undefined;

/** The current USD/TRY rate. It never fails: without the bulletin the last stored rate stays in use. */
export async function usdRate(): Promise<UsdRate> {
  if (cached && cached.until > Date.now()) return cached.value;
  loading ??= load().then(({ value, validMs }) => {
    cached = { value, until: Date.now() + validMs };
    return value;
  }).finally(() => { loading = undefined; });
  return loading;
}
