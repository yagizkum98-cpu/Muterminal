import Head from 'next/head';
import styles from '../components/Pricing.module.css';

// Draft notice: the data controller's legal name and address must be completed and reviewed before relying on it.
export default function Kvkk() {
  return <div className={styles.page}>
    <Head><title>KVKK Aydınlatma Metni | MuTerminal</title></Head>
    <header className={styles.top}><a href="/" className={styles.brand}>
      <img src="/muterminal-barcode-mark.svg" width="48" height="32" alt="" />MuTerminal
    </a></header>
    <main className={styles.content}>
      <article className={styles.legal}>
        <h1>KVKK Aydınlatma Metni</h1>
        <p>Bu metin, 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında, MuTerminal web sitesi ve uygulaması
          üzerinden paylaştığınız kişisel verilerin nasıl işlendiğini açıklar.</p>
        <h2>Veri sorumlusu</h2>
        <p>MuTerminal (veri sorumlusu unvanı ve adresi bu bölümde yer alır).</p>
        <h2>İşlenen kişisel veriler</h2>
        <ul>
          <li>Kimlik ve iletişim bilgileri: ad soyad, e-posta adresi, telefon numarası</li>
          <li>Firma bilgileri: firma adı ve seçilen abonelik paketi</li>
          <li>Hesap ve işlem güvenliği bilgileri: kullanıcı adı, şifre özeti, oturum ve giriş kayıtları</li>
          <li>Talep içerikleri: iletişim formunda ve başvurularda yazdığınız mesajlar</li>
        </ul>
        <h2>İşleme amaçları ve hukuki sebepler</h2>
        <p>Verileriniz; deneme ve abonelik başvurularını değerlendirmek, hesabınızı açmak ve yönetmek, ödemeleri doğrulamak,
          taleplerinize dönüş yapmak ve hizmet güvenliğini sağlamak amaçlarıyla işlenir. Bu işleme, KVKK madde 5/2 kapsamında
          sözleşmenin kurulması ve ifası, hukuki yükümlülüklerin yerine getirilmesi ve meşru menfaat hukuki sebeplerine dayanır.</p>
        <h2>Aktarım</h2>
        <p>Verileriniz yalnızca hizmetin sunulması için gerekli olduğu ölçüde barındırma ve altyapı hizmeti aldığımız
          sağlayıcılarla ve yasal olarak yetkili kurumlarla paylaşılabilir.</p>
        <p>MU asistanına yazdığınız mesajlar, yapay zekâ yanıtları etkin olduğunda yanıt üretmek için yurt dışındaki yapay zekâ
          hizmet sağlayıcısına (Anthropic) iletilir. Asistana kişisel veri veya şifre yazmayın.</p>
        <h2>Haklarınız</h2>
        <p>KVKK madde 11 uyarınca verilerinizin işlenip işlenmediğini öğrenme, bilgi talep etme, düzeltilmesini veya silinmesini
          isteme ve işlemeye itiraz etme haklarına sahipsiniz. Taleplerinizi <a href="/#goruselim">Görüşelim</a> formu üzerinden
          iletebilirsiniz.</p>
      </article>
    </main>
  </div>;
}
