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

## Veri kaynakları

| Veri | Kaynak | Durum |
|---|---|---|
| Trafik (sayısal) | TomTom Flow Segment Data, 81 il merkezi | Çalışıyor (81/81), hepsi saatte bir (kota ~1.950/2.500 istek/gün, `config.py`). Noktalar şehir içi caddede (Aralık 2026'da 18 il düzeltildi) |
| Trafik (harita) | TomTom Flow Tiles, tarayıcıdan | Çalışıyor |
| Meteoroloji | Open-Meteo (model) | Çalışıyor; analizde kontrol değişkeni |
| Hava kalitesi (ölçüm) | OpenAQ v3 | **Türkiye verisi bir aydan eski** (Kasım 2026) — pratikte boş |
| Hava kalitesi (model) | Open-Meteo / CAMS | Toplanıyor ama haritada GÖSTERİLMİYOR |
| Hava kalitesi (resmî) | Bakanlık (sim.csb.gov.tr) | Canlı erişim için CİMER izni bekleniyor; geçmiş veri elle indirilecek |

## Alınan kararlar (değiştirmeden önce okuyun)

1. **Yalnızca ölçüm verisi gösterilir.** Ekip model tahmini değil gerçek ölçüm istedi.
   `collector/aggregate.py` → `MODEL_FALLBACK = False`. İstasyonu olmayan il "veri yok" görünür.
2. **Düşük maliyetli sensörler il değerine katılmaz** (airqoon, AirGradient…).
   `openaq.py` → `LOW_COST_PROVIDERS`. Haritada görünür, analize girmez.
3. **İl değeri = resmî istasyonların medyanı.** Tek arızalı istasyon ilin değerini bozmasın diye.
4. **Snapshot şeması:** her tur tek doküman (`snapshots/{ts}` + `snapshots/latest`).
   İstasyon başına doküman yazmayın: Firestore ücretsiz yazma sınırını (20.000/gün) aşar.
5. **Zamanlayıcı GitHub Actions'ta, Vercel'de değil.** Vercel Hobby cron günde 1 kez çalışır.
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

## Sıradaki işler

1. Bakanlık indirme sayfasından (sim.csb.gov.tr/STN/STN_Report/StationDataDownloadNew)
   örnek dosya → içe aktarma betiği yazılacak.
2. CİMER başvurusu (Bakanlık'tan canlı veri izni).
3. GitHub Actions secrets: `TOMTOM_API_KEY`, `FIREBASE_SERVICE_ACCOUNT`, `OPENAQ_API_KEY`.
4. Vercel'e yayın (Root Directory: `web`). `npm run build` hiç çalıştırılmadı (geliştirme ortamında npm kapalı); ilk derleme Vercel'de olacak, TypeScript hatası çıkarsa logdan düzeltilecek.
5. ~~`web/lib/aqi.ts` eşik değerleri~~ — ulusal tabloyla doğrulandı (Kasım 2026); PM2.5 indekse katılmaz, CO eklendi.
6. ~~İl zaman serisi sayfası~~ — `/il/[plate]` yapıldı (yalnızca ölçüm; trafik ve PM10 ayrı grafiklerde, çift eksen yok).
7. Tahmin modeli, kullanılabilirlik testi (SUS) — form takvimine göre.

## Formdan farklı yapılanlar (raporda gerekçelendirilecek)

- Flask yerine Next.js (tek kod tabanı, sunucusuz yayın; Python analiz katmanı korundu).
- "Veritabanına kaydedilmeyecek" yerine Firestore (zaman serisi analizi geçmiş veri gerektirir).
- Google Maps API yerine TomTom (ücretsiz, kartsız; Google bu kullanımda ~240–500 $/ay).
- "Yapay (dummy) veri" B planı yerine gerçek yedek kaynaklar.
