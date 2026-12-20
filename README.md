# ◈ StakeFocus

**StakeFocus**, odaklanma oturumlarını bir MON stake mekanizmasıyla birleştiren, Monad Testnet üzerinde çalışan bir odaklanma uygulamasıdır. Kullanıcılar çalışma odaları oluşturabilir, kategorilere göre odaları filtreleyebilir, odaklanma süresi boyunca check-in yapabilir ve başarılı katılımcılarla ödül havuzunu paylaşabilir.

> ⚠️ Bu depo hackathon/demo geliştirme aşamasındadır. Deposit/withdraw bakiyesi ve oda oluşturma adımları arayüzde simüle edilebilir; gerçek stake, forfeit, check-in kaydı ve payout akışları MetaMask ile akıllı sözleşmeler üzerinden çalışır. Gerçek fon veya ana ağ kullanmadan önce sözleşme davranışlarını ve Supabase RLS politikalarını denetleyin.

## İçindekiler

- [Öne Çıkan Özellikler](#öne-çıkan-özellikler)
- [Nasıl Çalışır?](#nasıl-çalışır)
- [Ekran Görüntüleri](#ekran-görüntüleri)
- [Teknolojiler](#teknolojiler)
- [Kurulum](#kurulum)
- [Çevre ve Ağ Ayarları](#çevre-ve-ağ-ayarları)
- [Akıllı Sözleşmeler](#akıllı-sözleşmeler)
- [Proje Yapısı](#proje-yapısı)
- [Komutlar](#komutlar)
- [Güvenlik ve Demo Notları](#güvenlik-ve-demo-notları)

## Öne Çıkan Özellikler

- **Oda sistemi:** Study, Coding, Fitness, Art, Music, Reading ve Custom Hobby kategorilerinde oda oluşturma
- **Esnek süreler:** 30 dakika, 1 saat ve 3 saatlik odaklanma oturumları
- **MON stake:** Katılımcılar odaya katılmak için MON stake eder
- **Doğrulama seçenekleri:** Check-in butonu veya eşler arası doğrulama
- **Random check-in:** Oturum boyunca rastgele aralıklarla “Hala odaklanıyor musun?” doğrulaması
- **Forfeit mekanizması:** Erken ayrılan veya iki check-in'i kaçıran kullanıcı stake'ini kaybeder
- **Ödül havuzu:** Başarılı katılımcılar aktif kalan kullanıcılar arasında havuzu paylaşır
- **Canlı katılımcı görünümü:** Supabase Realtime Presence ile oda katılımcıları canlı takip edilir
- **MetaMask bağlantısı:** Monad Testnet'e otomatik ağ geçişi ve bağlama desteği
- **Zincir üzerinde ilerleme:** Odaklanılan dakika, toplam oturum ve XP bilgileri akıllı sözleşmeden okunur
- **Arama, kategori ve sıralama:** Aktif odalar havuz büyüklüğü veya en yeni hale göre sıralanabilir
- **Demo cüzdan:** MetaMask'a sahip olunmadan arayüz akışını deneyebilmek için demo kimlik seçeneği

## Nasıl Çalışır?

1. MetaMask ile giriş yapın veya demo cüzdanı seçin.
2. Aktif odaları inceleyin veya kendi odanızı oluşturun.
3. Süre, kategori, stake tutarı ve doğrulama yöntemini belirleyin.
4. Odaya katılmak için belirtilen MON tutarını stake edin.
5. Odaklanma süresince check-in bildirimlerini yanıtlayın.
6. Süre tamamlandığında başarılı katılım ödülünü talep edin.

Erken ayrılma veya check-in eksikliği durumunda stake forfeit olarak işlenir ve aktif kalan katılımcılara dağıtılır.

## Ekran Görüntüleri

### Ana Sayfa ve Aktif Odalar

![Ana sayfa ekran görüntüsü](docs/screenshots/home.png)

### Odaklanma Oturumu

![Odaklanma oturumu ekran görüntüsü](docs/screenshots/focus-session.png)

### Oda Oluşturma

![Oda oluşturma ekran görüntüsü](docs/screenshots/create-room.png)

Ek ekran görüntüleri için dosyaları `docs/screenshots/` klasörüne ekleyip bu bölümden bağlantılayabilirsiniz.

## Teknolojiler

- **Frontend:** React 19, TypeScript, Vite
- **Blockchain:** ethers.js 6, Monad Testnet
- **Cüzdan:** MetaMask ve EIP-1193
- **Realtime/Veri:** Supabase Realtime, Supabase Auth ve Supabase Database
- **Akıllı sözleşmeler:** Solidity ABI entegrasyonları
- **Stiller:** Modern CSS ve responsive bileşenler

## Kurulum

### Gereksinimler

- Node.js 20 veya üzeri
- npm
- MetaMask
- Monad Testnet'e bağlı test hesabı
- İnternet bağlantısı

### Projeyi çalıştırma

```bash
git clone https://github.com/Mustafaesat/monad-blitz.git
cd monad-blitz/frontend
npm install
npm run dev
```

Varsayılan Vite adresi genellikle `http://localhost:5173` olur.

Üretim derlemesi için:

```bash
npm run build
npm run preview
```

## Çevre ve Ağ Ayarları

Proje şu anda aşağıdaki servisleri kaynak kodundan referans gösterir:

- Monad Testnet RPC: `https://testnet-rpc.monad.xyz`
- Chain ID: `10143` (`0x279f`)
- Native token: `MON`
- Explorer: `https://testnet.monadvision.com`

MetaMask bağlı değilse uygulama ilk cüzdan bağlantısında ağ ekleme/düşürme işlemini teklif eder.

## Akıllı Sözleşmeler

Uygulamada iki sözleşme adresi kullanılır:

| Amaç | Adres |
|---|---|
| Oturum/Xp istatistikleri | `0xba4151d1E89654c6A5272E51EA3AAFf120d1D3f4` |
| Stake/oda işlemleri | `0xdfF7492042b96C674afD1050f2C81E3ae041eBc3` |

Desteklenen temel işlemler:

- Çalışma oturumu kaydetme
- Kullanıcı dakika, oturum ve XP istatistiklerini okuma
- Odaya stake ile katılma
- Check-in kayıtları
- Erken ayrılma/forfeit
- Oturum sonunda ödül talebi

## Proje Yapısı

```text
monad-blitz/
├── README.md
├── frontend/
│   ├── src/
│   │   ├── App.tsx          # Ana kullanıcı arayüzü ve oda akışları
│   │   ├── App.css          # Uygulama stilleri
│   │   ├── useMonadFocus.ts # MetaMask ve sözleşme işlemleri
│   │   ├── contract.ts      # Sözleşme adresleri ve ABI'ler
│   │   └── supabase.ts      # Supabase istemci yapılandırması
│   ├── .env.example         # Supabase ortam değişkeni şablonu
│   ├── public/
│   ├── index.html
│   └── package.json
└── package.json
```

## Komutlar

Frontend klasörü içinde:

```bash
npm run dev     # Geliştirme sunucusunu çalıştırır
npm run build   # TypeScript kontrolü ve üretim derlemesi
npm run lint    # Oxlint ile statik analiz
npm run preview # Üretim derlemesini yerel ortamda önizler
```

## Güvenlik ve Demo Notları

- Gerçek fonlarla kullanmadan önce sözleşme adreslerini, ağ yapılandırmasını ve işlem akışlarını denetleyin.
- Cüzdan işlemleri MetaMask üzerinden kullanıcı onayına bağlıdır.
- Uygulama, Supabase verilerini canlı odalar ve presence katılımcıları için kullanır.
- Demo cüzdan modu yalnızca arayüz akışını denemek içindir; gerçek zincir işlemleri değildir.