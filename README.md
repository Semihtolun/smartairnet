# SmartAirNet

Türkiye genelinde hava kirliliği ve trafik yoğunluğunu gösteren web tabanlı bilgi sistemi.
TÜBİTAK 2209-A Üniversite Öğrencileri Araştırma Projeleri Destekleme Programı kapsamında
geliştirilmektedir.

## Mimari

```
[Apify / Python]  UHKİA scrape ──┐
[Open-Meteo]      hava + meteo  ─┼──→ [Firestore] ──→ [Next.js] ──→ [MapLibre harita]
[TomTom]          flow segment  ─┘      snapshot        /api         + TomTom flow tiles
                                           ↑
[GitHub Actions]  15 dk'da bir ────────────┘
                  gecelik ──→ [Pandas analiz] ──→ stats + figürler
```

### Neden bu şekilde

| Karar | Gerekçe |
|---|---|
| Zamanlayıcı GitHub Actions'ta | Vercel Hobby cron günde yalnızca 1 kez çalışır; "anlık veri" iddiası bu sınırla ayakta kalmaz |
| Trafik haritası tile, analiz nokta | Nokta API'si günde 2.500 istekle sınırlı, ülkeyi kaplayamaz; tile 50.000 kotayla tüm Türkiye'yi kaplar ama sayı vermez |
| Snapshot başına tek doküman | İstasyon başına yazma günde 16.500+ yazma demek, Spark sınırı 20.000; snapshot şeması bunu 192'ye indirir |
| Analiz Python'da, grafik hem Python hem React | Form Pandas/Matplotlib/Seaborn taahhüt ediyor (makale figürleri); site etkileşimli grafik istiyor (Recharts) |
| Meteoroloji kontrol değişkeni | Kirlilik rüzgârdan trafikten güçlü etkilenir; kontrol edilmezse bulunan korelasyon sahtedir |

## Kurulum

### 1. Firebase

1. [console.firebase.google.com](https://console.firebase.google.com) → yeni proje
2. Firestore Database → Create database → **production mode**
3. Project Settings → Service accounts → Generate new private key → `serviceAccount.json`
4. `base64 -w0 serviceAccount.json` çıktısını saklayın

Firestore güvenlik kuralları (okuma herkese açık, yazma yalnızca service account):

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read: if true;
      allow write: if false;   // service account kuralları atlar
    }
  }
}
```

### 2. TomTom

[developer.tomtom.com](https://developer.tomtom.com) → ücretsiz hesap (kart istemez) → API key.
Panelden anahtarı kendi alan adınıza kısıtlayın.

### 3. Toplayıcıyı yerel test edin

```bash
cd collector
pip install -r requirements.txt
export TOMTOM_API_KEY=...
python collect.py --dry-run --force     # Firestore'a yazmaz, ekrana basar
```

Çıktı geliyorsa:

```bash
export FIREBASE_SERVICE_ACCOUNT=$(base64 -w0 ../serviceAccount.json)
python collect.py --force
```

### 4. GitHub Actions

Repo → Settings → Secrets and variables → Actions → şu secret'ları ekleyin:

- `TOMTOM_API_KEY`
- `FIREBASE_SERVICE_ACCOUNT`
- `UHKIA_STATIONS_URL` (opsiyonel)
- `UHKIA_LATEST_URL` (opsiyonel)

Actions sekmesinden **Veri Toplama → Run workflow** ile elle tetikleyip test edin.

### 5. Vercel

```bash
cd web
npm install
npm run dev     # http://localhost:3000
```

Vercel'e bağlarken **Root Directory** olarak `web` seçin. Environment variables:
`FIREBASE_SERVICE_ACCOUNT`, `NEXT_PUBLIC_TOMTOM_KEY`.

> Netlify kurmayın. İki ortamda env yönetmek öğrenci projesinde en sık kaybedilen zamandır.

### 6. UHKİA'yı bağlayın

Sistem Open-Meteo ile ilk günden çalışır. UHKİA'yı eklemek için:

1. <https://sim.csb.gov.tr/Services/AirQuality> → DevTools → Network → XHR
2. İstasyon listesi ve güncel ölçüm döndüren URL'leri not alın
3. GitHub secret'larına yazın
4. `collector/sources/uhkia.py` içindeki `FIELD_MAP`'i gerçek alan adlarıyla güncelleyin

Toplu (tüm istasyonları tek çağrıda döndüren) uç noktayı arayın — istasyon başına
ayrı çağrı 365 istek demektir.

## Analiz

```bash
cd analysis
pip install -r requirements.txt
PYTHONPATH=../collector python analyze.py --days 7 --figures
```

Figürler `analysis/output/` altına 300 DPI PNG olarak yazılır. Bunlar makale ve
sonuç raporu içindir; sitedeki grafikler ayrı olarak Recharts ile çizilir.

### Çıktının okunması

```
pm10               ham r=+0.294  kısmi r=+0.212  (meteoroloji etkisi +0.082, n=1344)
```

- **ham r** — trafik ile PM10 arasındaki doğrudan korelasyon
- **kısmi r** — rüzgâr, sıcaklık ve sınır tabakası yüksekliği kontrol edildikten sonra
- **meteoroloji etkisi** — aradaki fark; meteorolojinin ürettiği sahte ilişkinin büyüklüğü

Raporda **her ikisini de** verin. Aradaki fark bulgunun kendisidir.

## Kota bütçesi

| Servis | Kullanım | Ücretsiz kota | Doluluk |
|---|---|---|---|
| TomTom Flow Segment | 1.308 istek/gün | 2.500/gün | %52 |
| TomTom Flow Tiles | tarayıcıdan | 50.000/gün | düşük |
| Open-Meteo | 48 çağrı/gün | 10.000/gün | %0.5 |
| Firestore yazma | 192/gün | 20.000/gün | %1 |
| GitHub Actions | ~96 çalışma/gün | public repo'da sınırsız | — |
| Apify | UHKİA scrape | $5/ay kredi | değişken |

Kota matematiğini değiştirdiğinizde doğrulayın:

```bash
cd collector && python -c "
import config
from datetime import datetime, timezone
t1=t2=0
for h in range(24):
    for m in (0,15,30,45):
        n=datetime(2026,1,1,h,m,tzinfo=timezone.utc)
        if config.should_run(config.TIER1_EVERY_MINUTES,n): t1+=len(config.TIER1)
        if config.should_run(config.TIER2_EVERY_MINUTES,n): t2+=len(config.TIER2)
print('Günlük TomTom isteği:', t1+t2, '/ 2500')"
```

## Araştırma önerisiyle farklar

Form Flask diyor, bu repo Next.js kullanıyor. Sonuç raporunda gerekçelendirin:
tek kod tabanında SSR + serverless dağıtım, Python analiz katmanı korunmuştur.

Form "veriler veritabanına kaydedilmeyecek" diyor ama Hedef 3 zaman serisi analizi,
risk tablosu da "geçmiş verilerle analiz sürdürülür" vaat ediyor. Firestore bu
çelişkiyi düzeltir; raporda bu şekilde açıklayın.

Risk tablosundaki "dummy (yapay) veri" maddesini Open-Meteo ile değiştirin.
Sahte veri hakem gözünde zayıf bir B planıdır.

## Sınırlamalar (rapora yazın)

- İzleme istasyonları il bazında eşit dağılmamıştır; bazı illerde tek istasyon vardır
- Trafik verisi il merkezinde tek arter noktasından örneklenir, ili temsil etmez
- TomTom kırsal alanlarda düşük `confidence` döndürür; eşik altı kayıtlar elenir ve
  elenen sayı `cleaning_report` içinde raporlanır
- Open-Meteo ücretsiz katmanı ticari olmayan kullanımla sınırlıdır

## Veri kaynakları ve atıf

- Hava kalitesi: T.C. Çevre, Şehircilik ve İklim Değişikliği Bakanlığı, UHKİA (sim.csb.gov.tr)
- Hava kalitesi modeli: Open-Meteo (CAMS)
- Meteoroloji: Open-Meteo
- Trafik: TomTom Traffic API
- Taban harita: OpenStreetMap

UHKİA'yı çekerken `robots.txt` ve kullanım şartlarına uyun, istek aralığını saatlik
tutun (kaynak zaten saatlik güncellenir), sitede kaynağı açıkça belirtin.
