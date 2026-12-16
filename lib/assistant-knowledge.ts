import { annualDiscount, formatUsd, subscriptionPlans, trial } from './subscription-catalog';
import type { Language } from './language';

type Text = Record<Language, string>;
export type AssistantLink = { href: string; label: Text };
type Topic = { id: string; question: Text; keywords: string[]; answer: Text; link?: AssistantLink };

const planList = (language: Language) => subscriptionPlans.map(plan =>
  `${plan.name}: ${formatUsd(plan.price)}, ${plan.seats} ${language === 'tr' ? 'kullanıcı' : 'users'}`).join('\n');

const packages: AssistantLink = { href: '/pricing#paketler', label: { tr: 'Paketleri gör', en: 'See the packages' } };
export const contactLink: AssistantLink = { href: '/#goruselim', label: { tr: 'Görüşelim formunu aç', en: 'Open the contact form' } };

/** What MU knows about the product. It answers directly from here and is also the AI model's only source. */
export const assistantTopics: Topic[] = [
  { id: 'general', question: { tr: 'MuTerminal nedir?', en: 'What is MuTerminal?' },
    keywords: ['muterminal', 'nedir bu', 'ne ise yarar', 'tanit', 'what is', 'about'],
    answer: { tr: 'MuTerminal, mağaza ekiplerinin ürün ve lot bazında kontrol yaptığı, gerekçeli karar talebi oluşturduğu ve yöneticinin onay verdiği bir operasyon platformudur. Her karar ürün geçmişine kaydedilir.',
      en: 'MuTerminal is an operations platform where store teams check products by lot, create reasoned decision requests and managers approve them. Every decision is kept in the product history.' } },
  { id: 'expiry', question: { tr: 'SKT kontrolü nasıl yapılır?', en: 'How do I check expiry dates?' },
    keywords: ['skt', 'son kullanma', 'muexpiry', 'tarihi gec', 'expiry', 'expiration', 'lot'],
    answer: { tr: '1. MuScan Lite ile barkodu okutun veya Manuel ürün kaydını açıp SKT işlemini seçin.\n2. Ürünün lot ve son kullanma tarihini girin.\n3. Uygunsuzluk varsa gerekçenizi yazıp kaydedin.\n4. Yönetici talebi MuApproval Lite ekranında değerlendirir.',
      en: '1. Scan the barcode with MuScan Lite, or open the manual product entry and choose the expiry operation.\n2. Enter the lot and expiry date.\n3. If something is wrong, write your reason and save.\n4. The manager reviews the request in MuApproval Lite.' } },
  { id: 'block', question: { tr: 'MuBlock nedir?', en: 'What is MuBlock?' },
    keywords: ['mublock', 'blok', 'rks', 'delist', 'block'],
    answer: { tr: 'MuBlock; RKS, delist ve geçici blokajlı ürünleri takip eder. MuTerminal blokajı kayıt altına alır; blokajın kaldırılması yetkili sistemde ayrıca doğrulanmalıdır. MuCore ve üzeri paketlerde bulunur.',
      en: 'MuBlock tracks RKS, delisted and temporarily blocked products. MuTerminal records the block; lifting it must be confirmed separately in the authorised system. Included from MuCore up.' } },
  { id: 'return', question: { tr: 'İade nasıl takip edilir?', en: 'How are returns tracked?' },
    keywords: ['iade', 'mureturn', 'return'],
    answer: { tr: 'MuReturn depoya iade edilecek ürünleri ve teslim durumunu takip eder. Ürünü barkodla bulup iade işlemini seçin, lot, miktar ve gerekçeyi kaydedin. MuCore ve üzeri paketlerde bulunur.',
      en: 'MuReturn tracks products going back to the warehouse and their handover. Find the product by barcode, choose the return operation, then save the lot, quantity and reason. Included from MuCore up.' } },
  { id: 'label', question: { tr: 'MuLabel nedir?', en: 'What is MuLabel?' },
    keywords: ['mulabel', 'etiket', 'label'],
    answer: { tr: 'MuLabel Lite, etiketi olmayan, eksik veya hasarlı ürünler için barkodla tekli ya da toplu etiket talebi oluşturur. Yönetici talebi inceler, fiyatı doğrular, etiketleri yazdırır; etiket rafa yerleşince talep tamamlanır. Bu ek modül geliştirme aşamasındadır, henüz satışa açık değildir.',
      en: 'MuLabel Lite creates single or bulk label requests by barcode for products with missing or damaged labels. The manager reviews the request, confirms the price and prints the labels. This add-on is still in development and not on sale yet.' } },
  { id: 'shelf-count', question: { tr: 'Raf sayımı nasıl yapılır?', en: 'How do I count a shelf?' },
    keywords: ['mushelfcount', 'raf say', 'raf adedi', 'shelf count', 'count a shelf'],
    answer: { tr: 'MuShelfCount Lite ile reyonu ve raf kodunu seçer, ürünleri okutup sayılan adedi girersiniz. Sayım, hedef raf adediyle veya son doğrulanmış raf sayımıyla karşılaştırılır ve yönetici onayına gider. Yönetici yeniden sayım isteyebilir veya stok farkı kaydı açabilir. Bu ek modül geliştirme aşamasındadır, henüz satışa açık değildir.',
      en: 'In MuShelfCount Lite you choose the department and shelf code, scan the products and enter the counted quantity. It is compared with the shelf target or the last verified shelf count and goes to the manager, who can ask for a recount or open a stock difference. This add-on is still in development and not on sale yet.' } },
  { id: 'difference', question: { tr: 'Stok farkı nasıl kaydedilir?', en: 'How do I record a stock difference?' },
    keywords: ['stok', 'sayim', 'mudifference', 'fark', 'stock', 'count'],
    answer: { tr: 'MuDifference ile fiziksel sayım sonucunu ve sistemdeki miktarı girersiniz, fark kayda geçer. MuTerminal kaynak stok sisteminizi değiştirmez; stok hareketi yetkili sistemde yapılır. MuCore ve üzeri paketlerde bulunur.',
      en: 'In MuDifference you enter the physical count and the system quantity, and the difference is recorded. MuTerminal does not change your source stock system. Included from MuCore up.' } },
  { id: 'approval', question: { tr: 'Yönetici onayı nasıl çalışır?', en: 'How does manager approval work?' },
    keywords: ['onay', 'muapproval', 'reddet', 'talep', 'approval', 'approve', 'request'],
    answer: { tr: 'Personel gerekçeli bir talep oluşturur. Yönetici bunu MuApproval Lite ekranında görür; onaylar, reddeder veya ek kontrol ister. Sonuç personelin işlem geçmişinde görünür. Yönetici onayı MuCore ve üzeri paketlerde bulunur.',
      en: 'Staff create a reasoned request. The manager sees it in MuApproval Lite and approves it, rejects it or asks for another check. The result appears in the staff member’s history. Included from MuCore up.' } },
  { id: 'history', question: { tr: 'Karar geçmişini nereden görürüm?', en: 'Where is the decision history?' },
    keywords: ['gecmis', 'mulog', 'mudecision', 'karar', 'history', 'decision', 'log'],
    answer: { tr: 'MuDecision ürün ve lot bazında karar dosyalarını, MuLog ise gerekçeli karar geçmişini gösterir. Personel "Kendi İşlem Geçmişim", yönetici "Karar Geçmişi" ekranını kullanır.',
      en: 'MuDecision shows decision files by product and lot; MuLog shows the reasoned history. Staff use their own history screen and managers use the decision history.' } },
  { id: 'scan', question: { tr: 'Barkodla ürün nasıl sorgulanır?', en: 'How do I look up a product?' },
    keywords: ['barkod', 'muscan', 'qr', 'kamera', 'okut', 'sorgula', 'barcode', 'scan'],
    answer: { tr: 'Panelinizde MuScan Lite ekranını açın, barkodu kamerayla okutun veya ürün kodunu yazın. Ürün kartından ilgili işlemi başlatabilirsiniz.',
      en: 'Open MuScan Lite in your panel and scan the barcode with the camera or type the product code. You can start the related operation from the product card.' } },
  { id: 'evidence', question: { tr: 'Fotoğraflı kanıt eklenebilir mi?', en: 'Can I add photo evidence?' },
    keywords: ['foto', 'kanit', 'muevidence', 'photo', 'evidence'],
    answer: { tr: 'Evet. Hasarlı ambalaj, etiket veya SKT bilgisi gibi durumlarda talebe fotoğraf eklenebilir. MuPro ve üzeri paketlerde bulunur.',
      en: 'Yes. You can attach a photo, for example of damaged packaging, a label or an expiry date. Included from MuPro up.' } },
  { id: 'report', question: { tr: 'Rapor alabilir miyim?', en: 'Can I download reports?' },
    keywords: ['rapor', 'excel', 'pdf', 'indir', 'report', 'download'],
    answer: { tr: 'Evet. Yönetici panelinden operasyon ve reyon raporlarını indirebilirsiniz. Gelişmiş raporlar MuPro ve üzeri paketlerde bulunur.',
      en: 'Yes. Operation and department reports can be downloaded from the manager panel. Advanced reports are included from MuPro up.' } },
  { id: 'trace', question: { tr: 'MU TRACE nedir?', en: 'What is MU TRACE?' },
    keywords: ['trace', 'izlenebilir', 'geri cagir', 'hareket', 'recall', 'traceability'],
    answer: { tr: 'MU TRACE ürün hareketlerini, lot takibini ve geri çağırmayı gösterir. MuBusiness paketine dahildir ve panelin içinden açılır.',
      en: 'MU TRACE shows product movements, lot tracking and recalls. It is part of MuBusiness and opens from inside the panel.' } },
  { id: 'roles', question: { tr: 'Yönetici ve personel nasıl tanımlanır?', en: 'How are managers and staff added?' },
    keywords: ['personel', 'yonetici tanim', 'yonetici ekle', 'sube', 'firma admin', 'kullanici ekle', 'yetki', 'staff', 'branch', 'roles'],
    answer: { tr: 'Firma admini şubeleri düzenler ve her şubeye yönetici tanımlar. Yönetici kendi şubesinin personelini tanımlar. Herkes yalnızca kendi panelini görür.',
      en: 'The company admin sets up the branches and adds a manager to each one. The manager adds the staff of that branch. Everyone sees only their own panel.' } },
  { id: 'message', question: { tr: 'Yöneticime nasıl bilgi gönderirim?', en: 'How do I send information to my manager?' },
    keywords: ['bilgi gonder', 'yoneticime', 'mesaj gonder', 'message', 'inform'],
    answer: { tr: 'Personel panelinin üstündeki "Yöneticime bilgi gönder" alanını açıp mesajınızı yazın. Mesaj yalnızca kendi şubenizin yöneticisine gider.',
      en: 'Open "Send information to my manager" at the top of the staff panel and write your message. It goes only to the manager of your branch.' } },
  { id: 'academy', question: { tr: 'MuTerminal Akademi nedir?', en: 'What is MuTerminal Akademi?' },
    keywords: ['akademi', 'egitim', 'sertifika', 'sinav', 'ders', 'academy', 'training', 'course', 'certificate', 'exam'],
    answer: { tr: 'MuTerminal Akademi iki programdan oluşur: personel için 12 eğitim, yöneticiler için 15 eğitim. Her eğitimde kısa dersler, sesli animasyon, üç oyun (Kavram Avı, Harf Bulmacası, Doğru Sıralama), simülasyon ve 10 soruluk sınav vardır. Sınav; dersler, oyunlar ve simülasyon bitince açılır. Sınavı geçene rozet ve QR kodlu sertifika verilir; eğitimler MuTerminal CORE’da tanımlı personel ve yönetici hesaplarıyla açılır. Yönetici ve firma admini eğitim atayabilir.',
      en: 'MuTerminal Akademi has two programmes: 12 courses for staff and 15 for managers. Every course has short lessons, a narrated animation, three games (Concept Hunt, Letter Puzzle, Right Order), a simulation and a 10-question exam. The exam opens after the lessons, the games and the simulation. Passing the exam earns a badge and a certificate with a QR code; courses open with a staff or manager account of MuTerminal CORE. Managers and company admins can assign courses.' },
    link: { href: '/academy', label: { tr: 'Akademiyi aç', en: 'Open the academy' } } },
  { id: 'login', question: { tr: 'Panele nasıl girerim?', en: 'How do I sign in?' },
    keywords: ['giris', 'sifre', 'oturum', 'parola', 'login', 'sign in', 'password'],
    answer: { tr: 'Ana sayfanın altındaki "Panel girişi" bağlantısını kullanın; hesabınız tanımlı olduğu panele açılır. Şifrenizi unuttuysanız personel yöneticisine, yönetici firma adminine başvurur. Şifrenizi buraya yazmayın.',
      en: 'Use the "Panel sign-in" link at the bottom of the home page; your account opens its own panel. If you forgot your password, staff ask their manager and managers ask the company admin. Never type your password here.' },
    link: { href: '/?giris=form#admin-giris', label: { tr: 'Panel girişi', en: 'Panel sign-in' } } },
  { id: 'pricing', question: { tr: 'Paketler ve fiyatlar nedir?', en: 'What are the packages and prices?' },
    keywords: ['fiyat', 'paket', 'ucret', 'abonelik', 'kac tl', 'kdv', 'dolar', 'doviz', 'usd', 'dollar', 'price', 'pricing', 'package', 'plan', 'cost'],
    answer: { tr: `Mağaza başına aylık fiyatlar (+ KDV):\n${planList('tr')}\nÖdeme, TCMB döviz satış kuruyla TL olarak alınır; güncel TL karşılığı Fiyatlandırma sayfasındadır. Yıllık ödemede %${annualDiscount} indirim vardır. Toplam, paket fiyatı ile mağaza sayısının çarpımıdır.`,
      en: `Monthly prices per store (+ VAT):\n${planList('en')}\nYou pay in Turkish lira at the Central Bank selling rate; the pricing page shows the current lira amount. Annual payment has a ${annualDiscount}% discount. The total is the package price times the number of stores.` }, link: packages },
  { id: 'trial', question: { tr: 'Ücretsiz deneme var mı?', en: 'Is there a free trial?' },
    keywords: ['deneme', 'ucretsiz', 'demo', 'trial', 'free'],
    answer: { tr: `Evet. ${trial.days} gün boyunca ${trial.stores} mağaza ve ${trial.seats} kullanıcıyla MuCore'u kartsız deneyebilirsiniz. Başvurunuz onaylandıktan sonra hesabınız açılır.`,
      en: `Yes. You can try MuCore for ${trial.days} days with ${trial.stores} store and ${trial.seats} users, no card needed. Your account opens once the application is approved.` },
    link: { href: '/register', label: { tr: 'Denemeye başvur', en: 'Apply for the trial' } } },
  { id: 'payment', question: { tr: 'Ödeme nasıl yapılır?', en: 'How do I pay?' },
    keywords: ['odeme', 'havale', 'eft', 'iban', 'kredi karti', 'pay', 'transfer'],
    answer: { tr: 'Paketinizi seçip ödeme özetini onayladıktan sonra ödeme ekranında sunulan yöntemi ve size özel ödeme kodunu görürsünüz. Paket, ödeme doğrulandığında açılır.',
      en: 'After you choose a package and confirm the summary, the payment screen shows the available method and your payment code. The package opens once the payment is verified.' }, link: packages },
  { id: 'integration', question: { tr: 'ERP veya WMS ile çalışır mı?', en: 'Does it work with ERP or WMS?' },
    keywords: ['erp', 'wms', 'pos', 'entegrasyon', 'csv', 'api', 'integration'],
    answer: { tr: 'MuTerminal ERP ve WMS uyumuna yönelik tasarlanır. Bugün MuBusiness paketinde katalog ve stok verisi CSV ile aktarılabilir. Özel entegrasyon MuEnterprise teklifinde görüşülür.',
      en: 'MuTerminal is designed with ERP and WMS compatibility in mind. Today, catalogue and stock data can be imported by CSV in MuBusiness. Custom integration is discussed under MuEnterprise.' }, link: contactLink },
  { id: 'mobile', question: { tr: 'Telefonda çalışır mı?', en: 'Does it work on a phone?' },
    keywords: ['mobil', 'telefon', 'android', 'tablet', 'uygulama', 'mobile', 'phone', 'app'],
    answer: { tr: 'Evet, MuTerminal telefon, tablet ve bilgisayar tarayıcısında çalışır.', en: 'Yes, MuTerminal works in the browser on phones, tablets and computers.' } },
  { id: 'contact', question: { tr: 'Sizinle nasıl görüşebilirim?', en: 'How can I contact you?' },
    keywords: ['iletisim', 'gorus', 'ulas', 'destek', 'yardim', 'contact', 'support', 'help'],
    answer: { tr: 'Görüşelim formunu doldurmanız yeterli; ekibimiz size döner.', en: 'Just fill in the contact form and our team will get back to you.' }, link: contactLink },
];

export const unknownAnswer: Text = {
  tr: 'Bu konuda hazır bir bilgim yok. SKT kontrolü, blokaj, iade, stok farkı, yönetici onayı, paketler veya giriş hakkında sorabilirsiniz. İsterseniz ekibimize de yazabilirsiniz.',
  en: 'I have no information on that. You can ask about expiry checks, blocks, returns, stock differences, approvals, packages or signing in, or write to our team.',
};
const greeting: Text = { tr: 'Merhaba! Ben MU. MuTerminal hakkında ne öğrenmek istersiniz?', en: 'Hello! I am MU. What would you like to know about MuTerminal?' };
const thanks: Text = { tr: 'Rica ederim! Başka bir sorunuz olursa buradayım.', en: 'You are welcome! I am here if you have another question.' };

export const normalizeText = (text: string) => text.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i')
  .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Finds the best matching topic: every keyword found at the start of a word scores by its length. */
export function guideAnswer(message: string, language: Language): { text: string; link?: AssistantLink } {
  const text = ` ${normalizeText(message)} `;
  let best: Topic | undefined;
  let bestScore = 0;
  for (const topic of assistantTopics) {
    let score = Object.values(topic.question).some(question => normalizeText(question) === text.trim()) ? 1000 : 0;
    for (const keyword of topic.keywords) if (text.includes(` ${keyword}`)) score += keyword.length;
    // The product name appears in many questions, so it only decides when nothing more specific matches.
    if (topic.id === 'general' && score < 1000) score = Math.min(score, 1);
    if (score > bestScore) { best = topic; bestScore = score; }
  }
  if (best) return { text: best.answer[language], link: best.link };
  if (/^ (merhaba|selam|hello|hi|hey|gunaydin|iyi gunler)/.test(text)) return { text: greeting[language] };
  if (/ (tesekkur|sagol|sag ol|thank)/.test(text)) return { text: thanks[language] };
  return { text: unknownAnswer[language], link: contactLink };
}
