# MuTerminal iOS ve Android uygulaması

Bu klasör MuTerminal'in App Store ve Google Play'e çıkacak uygulama kabuğudur. Ana web projesinden ayrıdır; Vercel'deki siteyi etkilemez.
Uygulama açıldığında canlı MuTerminal mobil ekranını (`https://muterminal.vercel.app/mobil`) gösterir; panel, Akademi ve MU TRACE güncellemeleri uygulama yeniden yayınlanmadan gelir.

## Bugün çalışan: kurulabilir uygulama (PWA)

Mağazaya çıkmadan da MuTerminal telefona uygulama olarak kurulur ve MU bildirimleri gelir:

- **Android (Chrome):** muterminal.vercel.app/mobil → menü → *Uygulamayı yükle*. Bildirimler tarayıcıda da çalışır; resimli bildirim ve "Oyna / Paneli aç" düğmeleri görünür.
- **iPhone / iPad (iOS 16.4+):** Safari → Paylaş → *Ana Ekrana Ekle* → uygulamayı Ana Ekran'dan açıp **Bildirimleri aç**. iOS bildirimde başlık, metin ve uygulama simgesini gösterir; resim ve düğmeleri göstermez.

## Mağaza sürümü (daha sonra)

Gerekenler: Node 20+, Android için Android Studio, iOS için macOS + Xcode, Apple Developer ve Google Play Console hesapları.

```bash
cd mobile-app
npm install
npm run add:android      # android/ projesini oluşturur
npm run add:ios          # ios/ projesini oluşturur (macOS)
npm run assets           # resources/icon.png ve splash.png'den tüm simge ve açılış ekranlarını üretir
npm run sync
npm run open:android     # Android Studio: imzala → AAB → Google Play
npm run open:ios         # Xcode: Signing → Push Notifications yeteneği → Archive → App Store Connect
```

Uygulama kimliği: `app.muterminal.mobile` (mağaza hesabı açılınca gerekirse `capacitor.config.json` içinde değiştirin).

### Mağaza uygulamasında bildirimler

Web Push, uygulama içindeki tarayıcı görünümünde çalışmaz. Mağaza sürümünde MU bildirimleri için:

1. **Android:** Firebase projesi açın, `google-services.json` dosyasını `android/app/` içine koyun.
2. **iOS:** Apple Developer'da APNs anahtarı (.p8) oluşturun, Xcode'da *Push Notifications* ve *Background Modes → Remote notifications* yeteneklerini açın.
3. `@capacitor/push-notifications` ile alınan cihaz jetonu sunucuya kaydedilir ve gönderim FCM/APNs üzerinden yapılır (sunucu tarafı bu adım için eklenecek).

Mevcut web bildirimleri (Bildirimleri aç / kapat, MU karşılama bildirimi, günlük MU ipuçları) PWA'da bugünden çalışır.
