import { useTranslate } from './LanguagePicker';

type Module = { name: string; description: string; status?: string; available?: boolean };
type ModuleGroup = { title?: string; modules: Module[] };

const pilotGroups: ModuleGroup[] = [
  {
    title: 'MuTerminal CORE',
    modules: [
      { name: 'MuBlock', description: 'RKS, delist ve geçici blokaj takibi' },
      { name: 'MuExpiry', description: 'Lot ve son kullanma tarihi kontrolü' },
      { name: 'MuReturn', description: 'Depo iadesi ve teslim takibi' },
      { name: 'MuDifference', description: 'Fiziksel sayım ve stok farkı kaydı' },
      { name: 'MuDecision', description: 'Ürün ve lot bazında karar dosyası' },
      { name: 'MuLog', description: 'Gerekçeli karar geçmişi ve raporlar' },
      { name: 'MuDisplay Lite', description: 'Teşhir alanı, raf kontrol listesi, fotoğraf ve yönetici incelemesi' },
      { name: 'MuHotSale Lite', description: 'Lot uygunluğu kontrolü, satış önceliği ve kampanya önerisi' },
      { name: 'MuRecipe Lite', description: 'Reçeteli ürün işareti, reçete kartı ve üretim kontrol kaydı' },
    ],
  },
  {
    title: 'Pilot destek modülleri',
    modules: [
      { name: 'MuScan Lite', description: 'Barkod ve ürün koduyla sorgulama' },
      { name: 'MuProduct', description: 'Ürün kartı, fiyat ve koli bilgisi' },
      { name: 'MuStock Lite', description: 'Depo bazında kaynak stok kayıtları' },
      { name: 'MuSync Lite', description: 'Mağaza bazında katalog ve stok CSV aktarımı' },
      { name: 'MuApproval Lite', description: 'Yönetici onayı, ret ve ek kontrol' },
      { name: 'MuEvidence', description: 'Kontrol ve karar taleplerinde fotoğraflı kanıt' },
      { name: 'MuDashboard Lite', description: 'Pilot metrikleri, bekleyen onaylar ve SKT riskleri' },
      { name: 'MuTrace Lite', description: 'Ürünün lotlar arası karar geçmişi' },
    ],
  },
];

function TraceDestinations({ mobile }: { mobile: boolean }) {
  const t = useTranslate();
  const destinations = [
    // MU TRACE is a package feature reached from inside the panels; the public page only points to the packages.
    { name: 'MU TRACE', description: 'Ürün hareketleri, lot takibi ve geri çağırma · MuBusiness paketinde panelden erişilir', href: '/pricing#paketler', icon: 'trace' },
    { name: 'MU TRACE Mobil', description: 'Mobil barkod sorgulama ve saha kontrolleri · MuBusiness paketinde panelden erişilir', href: '/pricing#paketler', icon: 'mobile' },
  ];
  return <section id="izlenebilirlik-ve-mobil" className="roadmap-trace" aria-labelledby="roadmap-trace-title">
    <h4 id="roadmap-trace-title">{t('İzlenebilirlik ve mobil')}</h4>
    <ul className="roadmap-trace-links">
      {destinations.map(({ name, description, href, icon }) => <li key={icon}>
        <a href={href} aria-labelledby={`roadmap-link-${icon}`} aria-describedby={`roadmap-description-${icon}`} data-icon={icon}>
          <span className="roadmap-trace-icon" aria-hidden="true" />
          <span className="roadmap-trace-copy">
            <strong id={`roadmap-link-${icon}`}>{t(name)}</strong>{' '}
            <span id={`roadmap-description-${icon}`}>{t(description)}</span>
          </span>{' '}
          <span className="roadmap-trace-arrow" aria-hidden="true">↗</span>
        </a>
      </li>)}
    </ul>
  </section>;
}

function ModuleEntries({ modules }: { modules: Module[] }) {
  const t = useTranslate();
  return <ul className="roadmap-module-list">
    {modules.map(({ name, description, status, available }) => <li key={name}>
      <div className="roadmap-module-name">
        <strong>{t(name)}</strong>
        {status && <> <span className="roadmap-status" data-available={available || undefined}>{t(status)}</span></>}
      </div>
      <p>{t(description)}</p>
    </li>)}
  </ul>;
}

export default function ModuleRoadmap({ scanAvailable, dockAvailable, mobile }: {
  scanAvailable: boolean; dockAvailable: boolean; mobile: boolean;
}) {
  const t = useTranslate();
  const development: Module[] = [
    {
      name: 'MuScan', status: scanAvailable ? 'Etkin' : 'Tester erişimi', available: scanAvailable,
      description: 'Fiziksel ürün kontrolü ve gerekçeli karar talebi. Personel erişimi saha prosedürleriyle yaygınlaştırılır.',
    },
    {
      name: 'MuSync · ERP/WMS', status: 'Pilot altyapısı',
      description: 'CSV aktarımı ve kaynak stok kayıtları üzerine yetkili API bağlantısı planlanıyor.',
    },
    {
      name: 'MuAnalytics Lite', status: 'Planlanan',
      description: 'Yetkili satış ve stok verisiyle satış hızı ve stok eğilimi analizi.',
    },
    { name: 'MuDisplay', status: 'Planlanan', description: 'Teşhir görevleri, bildirimler ve raf kontrolleri.' },
    { name: 'MuHotSale', status: 'Planlanan', description: 'Satış hızı ve stok verisine dayalı kampanya önerileri.' },
    { name: 'MuRecipe', status: 'Planlanan', description: 'Bileşen, miktar, lot ve SKT doğrulama.' },
  ];
  const operations: Module[] = [
    {
      name: 'MuDock · Cross-Dock', status: dockAvailable ? 'Etkin' : 'Prototip · Pilot dışında', available: dockAvailable,
      description: 'Sevkiyat uygunluğu, varış noktası ve onay kaydı. Depo verisiyle doğrulama hedefleniyor.',
    },
    { name: 'MuWarehouse', status: 'Planlanan', description: 'Depo lokasyonları, kabul ve stok hareketlerinin takibi.' },
    { name: 'MuTransfer', status: 'Planlanan', description: 'Mağaza ve depolar arası transfer talebi, sevkiyat ve teslim takibi.' },
    { name: 'MuDisplay Analytics', status: 'Planlanan', description: 'Mağaza ve teşhir performansı analizi.' },
    { name: 'MuProduction', status: 'Planlanan', description: 'Üretim emirleri, reçete sürümleri, fire ve stok entegrasyonu.' },
  ];
  const phases: { title: string; period: string; overview: string; groups: ModuleGroup[] }[] = [
    { title: 'Mağaza pilotu', period: '0–3 ay',
      overview: 'Mağaza ekipleri için ürün kontrolü, yönetici onayı ve karar kaydı.', groups: pilotGroups },
    { title: 'Saha kullanımı ve entegrasyon', period: '3–6 ay',
      overview: 'Saha kontrollerinin yaygınlaştırılması ve yetkili kaynaklarla veri alışverişi.', groups: [{ modules: development }] },
    { title: 'Depo ve lojistik', period: '6–12 ay',
      overview: 'MuTerminal Operations ile depo, sevkiyat ve transfer süreçlerine genişleme.', groups: [{ modules: operations }] },
    { title: 'Satış ve üretim zekâsı', period: '12–24 ay',
      overview: 'Talep tahmini ve üretim risklerinin analizi.', groups: [{ modules: [
        { name: 'MuHotSale AI', status: 'Planlanan', description: 'Talep tahmini ve satış aksiyonu önerileri.' },
        { name: 'MuRecipe AI', status: 'Planlanan', description: 'Reçete sapmaları ve üretim risklerine yönelik öneriler.' },
      ] }] },
  ];

  return <section className="wrap modules-overview" id="moduller" aria-labelledby="modules-title">
    <h2 id="modules-title">{t('MuTerminal Yol Haritası')}</h2>
    <nav className="roadmap-nav" aria-label={t('Ürün yol haritası')}>
      {phases.map(({ title, period }, index) => <a key={title} href={`#asama-${index + 1}`}>
        <span className="roadmap-nav-meta">
          <span>{t('Aşama {number}', { number: index + 1 })}</span>{' '}<span>{t(period)}</span>
        </span>{' '}
        <strong>{t(title)}</strong>
      </a>)}
    </nav>
    {phases.map(({ title, period, overview, groups }, index) => <section className="roadmap-phase" key={title}
      id={`asama-${index + 1}`} aria-labelledby={`asama-${index + 1}-title`}>
      <header className="roadmap-phase-heading">
        <div className="roadmap-phase-title">
          <h3 id={`asama-${index + 1}-title`}>
            <span>{t('Aşama {number}', { number: index + 1 })}</span>{' '}{t(title)}
          </h3>{' '}
          <span className="roadmap-period">{t(period)}</span>
        </div>
        <p>{t(overview)}</p>
      </header>
      <div className={groups.length > 1 ? 'roadmap-groups' : 'roadmap-track'}>
        {groups.map(group => <div className="roadmap-group" key={group.title ?? title}>
          {group.title && <h4>{t(group.title)}</h4>}
          <ModuleEntries modules={group.modules} />
        </div>)}
      </div>
      {index === 0 && <TraceDestinations mobile={mobile} />}
    </section>)}
  </section>;
}
