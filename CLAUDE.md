# SmartAirNet — proje notları

Bu dosya, projede çalışan herkesin (insan ya da yapay zekâ) okuması için.
Kodu değiştirmeden önce "Alınan kararlar" bölümünü okuyun: listedeki her
madde bir sorunu çözmek için yapıldı, geri alınırsa sorun geri gelir.

## Proje

Türkiye genelinde hava kirliliği ve trafik yoğunluğunu harita üzerinde
gösteren, aralarındaki ilişkiyi analiz eden bir web sitesi. TÜBİTAK 2209-A
öğrenci araştırma projesi (KTÜ, danışman Dr. Öğr. Üyesi Murat Kılınç).
Üç kişilik ekip, üç bilgisayardan GitHub üzerinden çalışıyor.

## Klasörler

| Klasör | Ne | Nasıl çalışır |
|---|---|---|
| `collector/` | Veriyi toplayıp Firestore'a yazan Python programı | `cd collector` → `python collect.py --force` |
| `web/` | Next.js sitesi (harita) | `cd web` → `npm install` → `npm run dev` → http://localhost:3000 |
| `analysis/` | Pandas analizi ve rapor figürleri | `PYTHONPATH=../collector python analyze.py --days 7 --figures` |
| `.github/workflows/` | Otomatik toplama (15 dk) ve gecelik analiz | GitHub Actions |

## Gizli dosyalar — asla GitHub'a gitmez

- `serviceAccount.json` (proje kökü): Firebase anahtarı. Veritabanına tam yazma yetkisi verir.
- `web/.env.local`: `FIREBASE_SERVICE_ACCOUNT`, `NEXT_PUBLIC_TOMTOM_KEY`.
- Anahtarlar sohbetlere, ekran görüntülerine, log paylaşımlarına girmez.
  TomTom loglarında URL içinde `key=...` geçer; paylaşmadan önce silin.
- Toplayıcı anahtarları ortam değişkeninden okur (Windows PowerShell):
  ```powershell
  $env:FIREBASE_SERVICE_ACCOUNT = [Convert]::ToBase64String([IO.File]::ReadAllBytes("TAM\YOL\serviceAccount.json"))
  $env:TOMTOM_API_KEY = (Get-Content ..\web\.env.local | Select-String "NEXT_PUBLIC_TOMTOM_KEY").Line.Split("=",2)[1]
  $env:OPENAQ_API_KEY = "..."
  ```
  `ReadAllBytes` için göreli yol (`..\`) kullanmayın; .NET yanlış klasöre çözüyor.
- cron-job.org'daki GitHub anahtarı (`cron-veri-toplama`) yalnızca cron-job.org'da durur;
  koda, sohbete, ekran görüntüsüne girmez. Ayrıntı: "Otomatik veri toplama" bölümü.

## Otomatik veri toplama (zamanlayıcı)

GitHub'ın kendi zamanlayıcısı `*/15` yazılsa da işleri **günde 2–3 kez, rastgele
dakikalarda** başlatıyor (Aralık 2026'da gözlendi). Bu yüzden "Veri Toplama" iş akışı
dışarıdan tetikleniyor:

- **cron-job.org**, her 15 dakikada GitHub API'ye `POST` atar:
  `https://api.github.com/repos/Semihtolun/smartairnet/actions/workflows/collect.yml/dispatches`,
  gövde `{"ref":"main"}`, başlıklar `Authorization: Bearer <anahtar>`,
  `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`,
  `Content-Type: application/json`. Başarılı yanıt **204**.
- **Anahtar:** Semihtolun hesabında ince ayarlı (fine-grained) token `cron-veri-toplama`;
  yalnızca bu depo, yalnızca **Actions: Read and write**. **Son günü 7 Aralık 2027.**
- **Süre dolunca:** veri toplama sessizce günde 2–3 tura düşer (hata vermez).
  GitHub → Settings → Developer settings → Personal access tokens → anahtarı yenile
  (Regenerate) → cron-job.org'da görevin `Authorization` başlığını güncelle → Test run → 204.
- **API sürümü** `2022-11-28` Mart 2028'de kapanıyor; anahtarı yenilerken
  `X-GitHub-Api-Version` değerini de güncel sürüme çekin.
- **Durdurmak:** cron-job.org'da görevi Disable edin ya da anahtarı GitHub'dan silin.
  Sistem GitHub'ın kendi zamanlayıcısıyla çalışmaya devam eder; veri kaybolmaz.
- **Kontrol:** GitHub → Actions → Veri Toplama; satırlar 15 dk arayla `workflow_dispatch`
  olarak dizilmeli. Ya da Firestore `snapshots/latest.updated` alanı.
- **Kota:** TomTom ~1.950 istek/gün (81 il × saatlik; sınır 2.500; hesap `config.py` başında), Firestore ~200 yazma/gün (sınır 20.000),
  Actions public depoda ücretsiz.

## Veri kaynakları

| Veri | Kaynak | Durum |
|---|---|---|
| Trafik (sayısal) | TomTom Flow Segment Data, 81 il merkezi | Çalışıyor (81/81), hepsi saatte bir (kota ~1.950/2.500 istek/gün, `config.py`). Noktalar şehir içi caddede (Aralık 2026'da 18 il düzeltildi) |
| Trafik (harita) | TomTom Flow Tiles, tarayıcıdan | Çalışıyor |
| Meteoroloji | Open-Meteo (model) | Çalışıyor; analizde kontrol değişkeni |
| Hava kalitesi (ölçüm) | OpenAQ v3 | **Türkiye verisi bir aydan eski** (Kasım 2026) — pratikte boş |
| Hava kalitesi (model) | Open-Meteo / CAMS | Toplanıyor ama haritada GÖSTERİLMİYOR |
| Hava kalitesi (resmî) | Bakanlık (sim.csb.gov.tr) | Canlı erişim için Bakanlığa dilekçe (KTÜ üzerinden) hazırlandı, Aralık 2026; cevap bekleniyor. Geçmiş veri elle indirilecek |

## Alınan kararlar (değiştirmeden önce okuyun)

1. **Yalnızca ölçüm verisi gösterilir.** Ekip model tahmini değil gerçek ölçüm istedi.
   `collector/aggregate.py` → `MODEL_FALLBACK = False`. İstasyonu olmayan il "veri yok" görünür.
2. **Düşük maliyetli sensörler il değerine katılmaz** (airqoon, AirGradient…).
   `openaq.py` → `LOW_COST_PROVIDERS`. Haritada görünür, analize girmez.
3. **İl değeri = resmî istasyonların medyanı.** Tek arızalı istasyon ilin değerini bozmasın diye.
4. **Snapshot şeması:** her tur tek doküman (`snapshots/{ts}` + `snapshots/latest`).
   İstasyon başına doküman yazmayın: Firestore ücretsiz yazma sınırını (20.000/gün) aşar.
5. **Zamanlayıcı GitHub Actions'ta, Vercel'de değil.** Vercel Hobby cron günde 1 kez çalışır.
   GitHub'ın kendi zamanlaması düzensiz olduğu için tetikleme dışarıdan, cron-job.org'dan
   yapılır (bkz. "Otomatik veri toplama").
6. **Taban harita OpenFreeMap (vektör, anahtarsız).** CARTO API anahtarı istiyor;
   gri tonlu OSM PNG karoları bulanıktı. MapLibre'de metin katmanı (glyphs) EKLEMEYİN:
   dış font sunucusu "Unimplemented type: 4" hatasıyla haritayı bozdu.
7. **Renk paleti** `web/lib/palette.ts`: yeşil→sarı→turuncu→kırmızı→mor, renk körlüğüne
   göre ayarlı ("İyi" yeşili maviye kaydırıldı). Doğrulanmış; elle "güzelleştirmeyin".
8. **TomTom tile stili** `relative-delay`, `thickness=12`. `thickness`, `relative0` ile kullanılırsa 400 döner.
9. **Google Maps kullanılmıyor:** kredi kartı ister, Google verisi Google dışı haritada gösterilemez.
10. **Google Air Quality analizde kullanılamaz:** modelinin içinde trafik verisi var;
    trafik–kirlilik korelasyonunu baştan veriye gömer.
11. **Analizde ham korelasyon yetmez:** `analysis/analyze.py` meteorolojiyi (rüzgâr, sıcaklık,
    sınır tabakası) kontrol eden kısmi korelasyon kullanır. Raporda ikisi birlikte verilir.

12. **`snapshots/latest` birleştirilir, baştan yazılmaz** (`firestore_client.merge_latest`).
    Her tur her kaynağı çekmez; baştan yazılırsa site çoğu zaman 4 ilin trafiğini gösterir,
    hava ve meteoroloji saatin dörtte üçünde boş kalır. Trafik plaka plaka birleşir; gelmeyen
    alan önceki değerinde kalır. `updated` alanı her grubun son toplanma zamanını tutar.
    Geçmiş kaydı (`snapshots/{ts}`) yalnızca o turun ham verisidir; analiz bundan etkilenmez.
13. **Toplama zamanı verinin yaşına göre** (`config.is_due`), saat dilimine göre değil.
    Eski `should_run` saatlik kaynakları yalnızca :00–:14 arasında başlayan turda
    çalıştırıyordu; GitHub'ın rastgele saatli turlarının hiçbiri denk gelmeyince Firestore
    28 Kasım–4 Aralık arasında hiç güncellenmedi. `should_run` yalnızca son toplama zamanı
    okunamadığında yedektir.
    Gruplar aynı turda toplanır (`ALIGN_TOLERANCE_MINUTES`): bir grup toplanırken zamanı
    20 dk içinde gelecek gruplar da katılır. Aksi hâlde gruplar farklı dakikalara kayar ve
    hiçbir kayıtta trafik + kirletici + meteoroloji birlikte olmaz (Aralık 2026'da gecelik
    analiz bu yüzden "0 gözlem" verdi). Analiz ayrıca her ili saatlik satırlara birleştirir
    (`analyze.to_hourly`); bu iki önlemden biri kaldırılırsa analiz yine boş kalır.
14. **TomTom secret adı:** GitHub'da `NEXT_PUBLIC_TOMTOM_KEY` olarak kayıtlı; `collect.yml`
    `TOMTOM_API_KEY` yoksa onu kullanır. Secret'ı yeniden adlandırmanız gerekmez.
15. **Harita kutusu `.map-area > .map` seçicisiyle konumlanır.** `maplibre-gl.css`,
    `.maplibregl-map { position: relative }` verir ve `globals.css`'ten sonra yüklenir;
    yalın `.map` seçicisi ezilir, kutunun yüksekliği 0 olur ve harita hiç görünmez.

16. **Trafik ölçüm noktası şehir içi caddede olmalı.** TomTom bir noktayı en yakın yol
    parçasına bağlar; merkeze yakın bir nokta bile şehrin yanından geçen şehirlerarası yola
    yapışabilir. Aralık 2026'da 18 ilde böyleydi (serbest akış 52–84 km/s): otoyol akışı
    ölçülüyor, tıkanıklık düşük çıkıyordu. Yeni nokta seçerken: TomTom yol parçası şehir
    içinde kalsın (merkeze ≤3,5 km), serbest akış 20–55 km/s, güvenilirlik ≥0,8, FRC3/FRC4
    öncelikli. Koordinat `collector/data/provinces.json` VE `web/data/provinces.json`'da
    aynı olmalı. Bu 18 ilin Aralık 2026 öncesi ölçümleri farklı yollardan; analizde
    öncesi-sonrası karşılaştırılmamalı.
    Ters yönü de var: çok yavaş ya da sınıfı düşük yol (serbest akış < 20 km/s veya FRC6/FRC7)
    ara sokaktır, şehrin trafiğini göstermez. 10 ilde böyleydi (İstanbul Sultanahmet'te
    16 km/s; Antalya, Balıkesir, Bartın, Bayburt, Karaman, Kastamonu, Kütahya, Osmaniye,
    Tekirdağ); 11 Aralık 2026'da düzeltildi (İstanbul: Barbaros Bulvarı). Bu illerin o
    tarihten önceki trafik verisi de sonrasıyla karşılaştırılmamalı.

17. **"İldeki en yoğun yer" analize girmez.** `/api/yogun` (`web/lib/yogunluk.ts`) TomTom
    vektör akış karolarından ildeki yavaşlamış yolları bulur; yalnızca haritada yer göstermek
    içindir. Analiz, il merkezindeki sabit ölçüm noktasını kullanır (karar 16): yeri her saat
    değişen bir ölçüm zaman serisi olarak karşılaştırılamaz. Karo kotasından (50.000/gün) düşer,
    toplayıcının 2.500'lük kotasına dokunmaz; il başına 10 dakika önbelleklidir.

18. **Rapora yalnızca gerçek ölçümle yapılan analiz girer.** Gecelik analizin kirleticileri model
    tahminidir (`pollutant_source: model_open_meteo`); boru hattını sınamak içindir. Ölçümle:
    Bakanlık sayfasından istasyon istasyon indirilen Excel'ler `data/bakanlik/` klasörüne konur,
    `cd analysis` → `python analyze.py --days 30 --olcum ../data/bakanlik`
    (`PYTHONPATH=../collector`). Sonuç `analysis/output/olcum_analizi.json`.
    - Excel'ler depoya GİRMEZ (`.gitignore`): depo herkese açık, dilekçede ham veriyi
      dağıtmayacağımızı taahhüt ediyoruz. Ekip dosyaları kendi arasında paylaşır.
    - Saat damgası saatin SONU sayılır (12:00 = 11:00–12:00 ortalaması). Bu bir varsayımdır;
      gerekçesi `analysis/bakanlik.py` başında, Bakanlık'tan doğrulanmalı.
    - Ölçüm noktası taşınmadan önceki trafik analizden çıkarılır (`NOKTA_DEGISIMI`, karar 16).

## Sıradaki işler

1. ~~Bakanlık Excel'lerini içe aktarma betiği~~ — `analysis/bakanlik.py` (karar 18). Kalan: birkaç
   ilin istasyonlarını en az bir aylık dönem için indirmek
   (sim.csb.gov.tr/STN/STN_Report/StationDataDownloadNew).
2. Bakanlığa veri erişim dilekçesi (canlı saatlik veri, istasyon listesi, geçmiş veri, sitede
   gösterim izni): taslak hazır; bölüm/iletişim bilgisi ve imzalarla KTÜ üzerinden gönderilecek.
3. ~~GitHub Actions secrets~~ — tanımlı (`FIREBASE_SERVICE_ACCOUNT`, `NEXT_PUBLIC_TOMTOM_KEY`,
   `OPENAQ_API_KEY`); Aralık 2026'dan beri tetikleme 15 dakikada bir, toplama saatte bir.
4. Vercel'e yayın (Root Directory: `web`). Yerel `npm run build` Aralık 2026'da `tasarim/refract` dalında başarıyla geçti (tip kontrolü dahil); `main` üzerinde ayrıca denenmedi.
5. ~~`web/lib/aqi.ts` eşik değerleri~~ — ulusal tabloyla doğrulandı (Kasım 2026); PM2.5 indekse katılmaz, CO eklendi.
6. ~~İl zaman serisi sayfası~~ — `/il/[plate]` yapıldı (yalnızca ölçüm; trafik ve PM10 ayrı grafiklerde, çift eksen yok).
7. Tahmin modeli, kullanılabilirlik testi (SUS) — form takvimine göre.

## Formdan farklı yapılanlar (raporda gerekçelendirilecek)

- Flask yerine Next.js (tek kod tabanı, sunucusuz yayın; Python analiz katmanı korundu).
- "Veritabanına kaydedilmeyecek" yerine Firestore (zaman serisi analizi geçmiş veri gerektirir).
- Google Maps API yerine TomTom (ücretsiz, kartsız; Google bu kullanımda ~240–500 $/ay).
- "Yapay (dummy) veri" B planı yerine gerçek yedek kaynaklar.
