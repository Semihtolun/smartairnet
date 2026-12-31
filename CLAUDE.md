# SmartAirNet — proje notları

Bu dosya, projede çalışan herkesin (insan ya da yapay zekâ) okuması için.
Kodu değiştirmeden önce "Alınan kararlar" bölümünü okuyun: listedeki her
madde bir sorunu çözmek için yapıldı, geri alınırsa sorun geri gelir.

## Proje

Türkiye genelinde hava kirliliği ve trafik yoğunluğunu harita üzerinde
gösteren, aralarındaki ilişkiyi analiz eden bir web sitesi. TÜBİTAK 2209-A
öğrenci araştırma projesi (KTÜ, danışman Doç. Dr. Murat Kılınç).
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
- `web/.env.local`: `FIREBASE_SERVICE_ACCOUNT`, `NEXT_PUBLIC_TOMTOM_KEY`, `WAQI_TOKEN`.
- Anahtarlar sohbetlere, ekran görüntülerine, log paylaşımlarına girmez.
  TomTom loglarında URL içinde `key=...` geçer; paylaşmadan önce silin.
- Toplayıcı anahtarları ortam değişkeninden okur (Windows PowerShell):
  ```powershell
  $env:FIREBASE_SERVICE_ACCOUNT = [Convert]::ToBase64String([IO.File]::ReadAllBytes("TAM\YOL\serviceAccount.json"))
  $env:TOMTOM_API_KEY = (Get-Content ..\web\.env.local | Select-String "NEXT_PUBLIC_TOMTOM_KEY").Line.Split("=",2)[1]
  $env:OPENAQ_API_KEY = "..."
  $env:WAQI_TOKEN = (Get-Content ..\web\.env.local | Select-String "^WAQI_TOKEN").Line.Split("=",2)[1]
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
- **Kota:** TomTom Flow Segment Data ayda 20.000 istek; trafik günde 7 saatte toplanır, ~17.600 istek/ay
  (hesap `config.py` başında; bkz. karar 31), Firestore ~200 yazma/gün (sınır 20.000),
  Actions public depoda ücretsiz.

## Veri kaynakları

| Veri | Kaynak | Durum |
|---|---|---|
| Trafik (sayısal) | TomTom Flow Segment Data, 81 il merkezi | 81 il, günde 7 saat: 07, 08, 09, 13, 17, 18, 19 (karar 31). **19 Aralık 2026 18:42 – kota yenilenene kadar (muhtemelen 1 Ocak 2027) veri YOK:** ücretsiz kota bitti, TomTom 403 `InsufficientFunds` döndü. Noktalar şehir içi caddede (Aralık 2026'da 18 il düzeltildi) |
| Trafik (harita) | TomTom Flow Tiles, tarayıcıdan | Çalışıyor |
| Meteoroloji | Open-Meteo (model) | Çalışıyor; analizde kontrol değişkeni |
| Hava kalitesi (güncel, haritada) | WAQI (aqicn.org), Bakanlığın istasyonları | PM10 (son 24 saatin ortalaması) 68 il, NO₂ (saatlik) 65 il; 231 istasyon (30 Aralık 2026). Analize girmez (karar 32) |
| Hava kalitesi (ölçüm) | OpenAQ v3 | **Türkiye verisi bir aydan eski** (Kasım 2026) — pratikte boş |
| Hava kalitesi (model) | Open-Meteo / CAMS | Toplanıyor ama haritada GÖSTERİLMİYOR |
| Hava kalitesi (resmî) | Bakanlık (sim.csb.gov.tr) | Canlı veri yok. Dilekçe GÖNDERİLMEYECEK (ekip kararı, 23 Aralık 2026). Geçmiş veri sayfadan elle indirilir (karar 18) |
| Hava kalitesi (geçmiş) | EEA indirme servisi (Türkiye, doğrulanmış E1a) | Saatlik, 2015–2025, PM10'da 343 dosya. Canlı değil: EEA'nin güncel (E2a) servisinde Türkiye boş (Aralık 2026'da denendi) |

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
8. **TomTom tile stili** `relative0` (Aralık 2026'dan beri, `web/lib/harita.ts`): akıcı yollar
   dahil tüm yollar renklenir (yeşil → kırmızı); kullanıcı her şehirde yolların durumunu görmek
   istedi. Önceki `relative-delay` + `thickness=12` yalnızca gecikmeli yolları çiziyordu.
   `thickness` EKLEMEYİN: `relative0` ile kullanılırsa TomTom 400 döner.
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

19. **Erişilebilirlik paneli** (`web/components/Erisilebilirlik.tsx`, `web/lib/erisilebilirlik.ts`,
    `web/app/erisilebilirlik.css`; kısayol Alt+A). Ayarlar `<html>` üzerinde `a11y-*` sınıfları ve
    `data-theme` olarak uygulanır, tarayıcıda (`localStorage`) saklanır; `<head>`'deki küçük betik
    (`ON_YUKLEME`) sayfa çizilmeden uygular. Profiller (Az Gören, Disleksi, DEHB, Epilepsi…) WCAG 2.2,
    BDA, RNIB, W3C COGA kaynaklıdır; gerekçeleri panelde yazar.
    - Profiller açık profil listesi + elle yapılan değişiklik olarak tutulur, ayar değerinden
      çıkarılmaz: aksi hâlde aynı ayarı paylaşan profiller birbirini açıp kapatıyordu (DEHB ↔ Epilepsi).
    - Gri tonlama / doygunluk filtresi EKLEMEYİN: veri renklerini (karar 7) bozar.
    - Tema değişimi `sa-tema` olayıyla duyurulur (`onThemeChange`); hareketli bileşenler
      (rüzgâr zemini, harita uçuşları) `hareketAzalt()`'a bakar.
20. **Harita bileşenlerinde "hazır" bilgisi harita nesnesidir, boolean değil.** Tema değişince
    (koyu tema, Katarakt profili) harita baştan kurulur; aynı turda çalışan efektler eski `ready=true`
    değerini görüp yüklenmemiş haritaya katman ekliyor, MapLibre "Style is not done loading" ile
    sayfayı çökertiyordu (Aralık 2026). `MapView` ve `YogunHarita` efektleri `hazir === map.current`
    koşuluyla çalışır.
21. **Harita sayfasında il tıklanınca il kartı açılır** (`web/components/IlKarti.tsx`): trafik, hava
    (yalnızca resmî ölçüm, karar 1) ve meteoroloji bir arada; MapLibre açılır kutusu yerine haritanın
    sol üstünde sabit kart, telefonda alttan açılan panel. Açılır kutu ekrandan taşıyordu.
22. **Harita adresi (`/harita?il=34&katman=trafik`) yalnızca tarayıcıda okunur** (`web/lib/haritaAdresi.ts`,
    `MapView` içinde `useEffect`). `app/harita/page.tsx`'te `searchParams` ya da `useSearchParams` KULLANMAYIN:
    sayfa dinamikleşir, 5 dakikalık önbellek (`revalidate = 300`) bozulur ve her ziyaret Firestore'u okur.
    Bu yüzden paylaşım kartı (Open Graph) ilin adını değil sitenin genel başlığını gösterir; ilin adı
    `/il/[plate]` sayfasının `generateMetadata`'sında var.
23. **İl alanları verinin rengiyle boyanır** (`MapView`, `il-boya` katmanı; sınırlar `web/lib/sinirlar.ts` ile
    sonradan yüklenir). Renk noktalarla aynı yerden gelir (`ilRenkleri`); verisi olmayan il boyanmaz.
    - Boya zoom 7–9 arasında kaybolur: sınırlar sadeleştirilmiş, yakından gerçek sınırdan sapar.
    - Değer ilin tamamını değil tek bir yeri gösterir; lejanttaki "Renk, il merkezindeki değeri gösterir"
      notunu kaldırmayın.
    - Fare ve tıklama tek sorgudan geçer (istasyon → il noktası → il alanı). Katman başına ayrı dinleyici
      eklemeyin: istasyona tıklayınca altındaki ilin kartı da açılır.

24. **İl adları yazı katmanı değil, görseldir** (`web/lib/ilAdlari.ts`, `il-adlari` katmanı). Karar 6 yüzünden
    `text-field` kullanılmaz: her ad sitenin kendi yazı tipiyle tarayıcıda çizilir, simge olarak eklenir.
    - Adın noktanın hangi yanına yazılacağı hesaplanır (üst üste binen adı MapLibre gizler). `icon-size` ya da
      yakınlığa bağlı yeni bir boyut eklemeyin: MapLibre bunu çakışma hesabına katmaz, adlar kaybolur.
    - Telefonda Türkiye'nin tamamına bakarken 81 ad sığmaz; kalanlar yakınlaştırınca görünür.
    - Taban haritadaki aynı adlar süzülür ("Istanbul" / "İstanbul" iki kez yazılmasın).
25. **Telefon düzeni (≤ 860 px)** `globals.css` "Mobil" bölümünde ve `web/lib/altPanel.ts`'te; masaüstü bundan etkilenmez.
    - Sıra: katman düğmeleri → harita → başlık ve liste; hepsi ilk ekrana sığsın diye harita alçaktır (`--harita-h`).
      Katman düğmeleri DOM'da iki kez var (`KatmanSecici`), CSS birini gizler.
    - Lejant kapalı gelir, açılınca haritanın üstüne binmez, altına eklenir.
    - İl kartı `bottom` ile kayar, `transform` KULLANMAYIN: içindeki "?" kutuları `position: fixed`, yerleri bozulur.
      Özette kartın her yerinden, tam açıkken yalnızca tutamak ve başlıktan sürüklenir; içerik kaydırması karışmaz.
    - Erişilebilirlik düğmesi üst menünün sağındadır (bütün sayfalarda); sayfanın üstünde yüzerse değerleri örtüyor.
26. **"Son 24 saat" çubuğu** (`web/lib/son24.ts`, `web/components/ZamanCubugu.tsx`, `/api/son24`) ek Firestore
    sorgusu açmaz: `web/lib/gecmis.ts`'teki 7 günlük tek okumayı il grafikleriyle paylaşır. Kaydın biçimi değişirse
    `unstable_cache` anahtarını da değiştirin.
    - 18.00 saati 18.00–18.59 arasındaki turdur. Kaydı olmayan il boş kalır; komşu saatten değer taşınmaz.
    - Geçmiş saatte TomTom yolları gizlenir (yalnızca şu ana aittir); liste ve başlık o saate aittir, il kartı canlı kalır
      ve bunu söyler.
    - Meteoroloji ölçeği SABİTTİR (`karisimKoyulugu`: 10–2.000 m, logaritmik). O anki en düşük/en yüksek değere
      göre kaydırmayın: aynı renk her saatte başka yüksekliği gösterir.
    - Hava katmanında çubuk ancak en az 10 ilde güncel resmî ölçüm varsa görünür ve yalnızca PM10'u gösterir.
27. **İl sayfası** (`/il/[plate]`): özet sunucuda (`IlOzeti`, `IlCizimi`), il seçici ve grafikler `app/il/layout.tsx`'te.
    İl değişimi `router.push` ile gerçek geçiştir; `history.replaceState`'e dönmeyin: geri düğmesi önceki ile dönmez,
    sekme başlığı ve özet değişmez.
    - `dynamic = "force-static"` satırını kaldırmayın: Next 15.0 sayfayı dinamik sayar, 5 dakikalık önbellek çalışmaz ve
      her ziyaret Firestore'u okur.
    - Özet cümlesi yalnızca verideki değerleri söyler; sağlık tavsiyesi ve yorum eklemeyin.
    - `il-sinirlari.json` bu sayfada yalnızca sunucuda okunur (`server-only`).
    - Sunucu ve il kartı aynı yazımı kullansın diye `fmt`, `windFrom`, `ruzgarAdi` `web/lib/bicim.ts`'tedir.
28. **Tek tema ayarı, iki düğme.** Üst menüdeki açık/koyu düğmesi (`TemaDugmesi`) erişilebilirlik panelindeki "Tema"
    ayarını değiştirir (`temaSec`). İkisi de durumu `erisilebilirlik.ts`'teki `guncelDurum` / `durumDinle`'den okur;
    ayrı kayıt ya da ayrı tema değişkeni eklemeyin.
    - Düğmedeki simgeyi CSS seçer (sunucu temayı bilmez); React'la seçerseniz açılışta bir an yanlış simge görünür.
    - İstenen tema cihazın temasıysa ayar "Otomatik"e döner.
    - `MapView` temayı tarayıcıdan okumadan harita kurmaz (`temaOkundu`); yoksa koyu temada önce açık harita görünür.
29. **Ortak alt bilgi** (`AltBilgi`, `layout.tsx`) harita dışındaki bütün sayfalardadır. "Resmî görüş değildir" notu yalnızca
    oradadır, sayfalara yeniden yazmayın. Kurum logosu kullanılmaz. Üst menü ve alt bilgi sayfa listesini
    `web/lib/sayfalar.ts`'ten alır.
30. **Paylaşım görseli** (`web/lib/ilGorseli.tsx`, `/api/il-gorseli/[plate]/dikey|yatay`, düğme `GorselPaylas.tsx`): 1080×1350
    il kartından paylaşılır, 1200×630 `/il/[plate]` sayfasının Open Graph görselidir.
    - Resmî hava ölçümü yoksa hava satırı hiç çizilmez; "ölçüm yok" yazısı da, tahmin de eklemeyin (karar 1).
    - Yazı tipi `web/assets/fonts` içindeki Funnel ttf'leridir (woff2 çalışmaz). İçinde `µ ₂ ₃ ● ▲ ■` yoktur: birim
      "mikrogram" yazılır, şekiller çizilir. Yeni bir karakter eklerken önce yazı tipinde olduğuna bakın.
      `next.config.mjs`'teki `outputFileTracingIncludes` bu dosyaları Vercel paketine koyar; kaldırmayın.
    - 10 dakikalık önbellek bellektedir, ISR değildir: ISR süresi dolan görseli bir kez daha verir, eski veri paylaşılırdı.
    - Zemindeki çizgiler ilin rüzgâr yönü ve hızıdır. Kısa ve düz çizmeyin, yağmura benziyor.
    - Next 15.0.x'in `next/og` paketi Windows'ta "Invalid URL" ile çöker; dosyanın başındaki düzeltme yalnızca Windows'ta çalışır.
31. **Trafik günde 7 saatte toplanır** (`config.TRAFFIC_HOURS_TR` = 07, 08, 09, 13, 17, 18, 19 Türkiye saati;
    `config.traffic_due`). TomTom Flow Segment Data'nın ücretsiz kotası ayda 20.000 istek; 81 il saatte bir ~58.000
    eder ve kota 19 Aralık 2026'da bitti. 81 il × 7 × 31 = 17.577. Ekip yoğun saatleri korumayı seçti (24 Aralık 2026):
    analiz trafiğin kirliliğe etkisini en çok sabah ve akşam zirvesinde görür.
    - Her saat diliminde bir kez toplanır; o saatin ilk turu alamazsa aynı saatin sonraki turu yeniden dener.
    - Trafik hizalama payıyla (`ALIGN_TOLERANCE_MINUTES`) erken toplanmaz; yalnızca hava ve meteoroloji hizalanır.
    - Analizde trafik artık yalnızca bu saatlerde var; 19 Aralık 2026 öncesi saatlikti. Saatlere göre karşılaştırma
      yapılırken iki dönem ayrı tutulmalı. Gece trafiği ölçülmüyor.
    - Saat eklemeden önce `config.py` başındaki kota hesabını güncelleyin.
32. **Güncel hava değeri WAQI'den gelir** (`collector/sources/waqi.py`, `web/lib/havaKaynagi.ts`; anahtar `WAQI_TOKEN`,
    GitHub secret'ı da aynı adda). İstasyonlar Bakanlığın Ulusal Hava Kalitesi İzleme Ağı'dır; başka ağlar süzülür.
    - PM10 o anki ölçüm DEĞİL, son 24 saatin ortalamasıdır (30 Aralık 2026'da 13 İBB istasyonuyla karşılaştırıldı:
      12'sinde fark < 2 µg/m³; saatlik değerle uyuşmuyor). NO₂ ise SAATLİKTİR. Kayıtlardaki `avg: "24h"` yalnızca PM10 içindir;
      sitedeki "24 saatlik" / "saatlik" yazılarını (`olcumSuresi`) kaldırmayın.
    - WAQI ABD EPA indeksi verir, µg/m³'e geri çevrilir. NO₂'de 1 ppb = 2,05 µg/m³ (WAQI'nin kullandığı 0 °C katsayısı):
      26 değerin 25'inde fark ≤ 2 µg/m³. Bunu "doğrusu 1,91" diye değiştirmeyin, değerler %7 düşük çıkar.
      Ankara Törekent'te Bakanlık Excel'iyle de tuttu (30 Aralık 2026 17:00: NO₂ 79,1 / 79,6; PM10 13,0 / 13,0).
    - SO₂, O₃, CO alınmaz: SO₂ yalnızca çok düşük değerlerde denendi, öbürleri denenmedi. Eklemeden önce aynı
      karşılaştırmayı yapın; ham indeksi µg/m³ gibi göstermeyin.
    - Yalnızca `snapshots/latest`e yazılır (`latest_only`), geçmiş kaydına ve analize GİRMEZ: şartlar arşiv dağıtımını
      yasaklıyor, WAQI'ye de böyle bildirildi. Bu yüzden hava için "Son 24 saat" çubuğu ve PM10 zaman grafiği yok.
    - WAQI'ye ve kaynak ağa atıf zorunlu (`HavaKaynagi`). Veri satılamaz, ücretli hizmette kullanılamaz.
    - 12 saatten eski değer alınmaz, NO₂'de sınır 6 saat (WAQI bazen 6 saate yakın yenilenmiyor; sınırı kısaltırsanız harita boşalır); o il "veri yok" görünür.
    - Güncel istasyonu olmayan ilde son PM10 (en çok 7 günlük) SOLUK renkte ve tarihiyle gösterilir (ekip kararı,
      31 Aralık 2026): `source: "station_old"`, `eskiOlcum`. "station" yapmayın: sıralamaya, "N ilde güncel ölçüm"
      sayısına ve paylaşım görseline girer. 31 Aralık'ta 8 il böyle: Aksaray, Bingöl, Bitlis, Diyarbakır, Hakkari, Muş,
      Siirt, Tunceli. Boş kalan 5 il: Adıyaman (PM10 göndermiyor), Mardin (yalnızca eski NO₂), Van, Batman ve
      Kahramanmaraş (WAQI'deki istasyonları uzun süredir sessiz).
    - Bakanlığın harita sayfasının kullandığı liste (sim.csb.gov.tr/Services/GetAirQualityStations) Van, Batman ve
      Diyarbakır'ı da güncel veriyor, ama belgelenmiş bir servis değil ve otomatik kullanım izni belirsiz. Ekip yalnızca
      WAQI'yi seçti (31 Aralık 2026).

## Sıradaki işler

1. ~~Bakanlık Excel'lerini içe aktarma betiği~~ — `analysis/bakanlik.py` (karar 18). Kalan: birkaç
   ilin istasyonlarını en az bir aylık dönem için indirmek
   (sim.csb.gov.tr/STN/STN_Report/StationDataDownloadNew).
2. ~~Bakanlığa veri erişim dilekçesi~~ — gönderilmeyecek (23 Aralık 2026). Güncel hava değeri
   WAQI'den geliyor (karar 32). Denenip bırakılanlar (ekip kararı, 24 Aralık 2026):
   - İBB Açık Veri (İstanbul, 27 istasyon, açık lisans): yerelde çalıştı, GitHub Actions'tan boş döndü
     (neden doğrulanmadı); ekip kaldırılmasını istedi. Kod `git show e814b78` geçmişinde duruyor.
   Site yayına girince adresi WAQI'ye bildirilecek (bildirimde söz verildi).
3. ~~GitHub Actions secrets~~ — tanımlı (`FIREBASE_SERVICE_ACCOUNT`, `NEXT_PUBLIC_TOMTOM_KEY`,
   `OPENAQ_API_KEY`; `WAQI_TOKEN` eklenmeli, yoksa hava haritası boş kalır); Aralık 2026'dan beri tetikleme 15 dakikada bir, toplama saatte bir.
4. Vercel'e yayın (Root Directory: `web`). Yerel `npm run build` 18 Aralık 2026'da `main` + erişilebilirlik ve il kartı değişiklikleriyle başarıyla geçti (tip kontrolü dahil).
5. ~~`web/lib/aqi.ts` eşik değerleri~~ — ulusal tabloyla doğrulandı (Kasım 2026); PM2.5 indekse katılmaz, CO eklendi.
6. ~~İl zaman serisi sayfası~~ — `/il/[plate]` yapıldı (yalnızca ölçüm; trafik ve PM10 ayrı grafiklerde, çift eksen yok).
7. Tahmin modeli, kullanılabilirlik testi (SUS) — form takvimine göre.

## Formdan farklı yapılanlar (raporda gerekçelendirilecek)

- Flask yerine Next.js (tek kod tabanı, sunucusuz yayın; Python analiz katmanı korundu).
- "Veritabanına kaydedilmeyecek" yerine Firestore (zaman serisi analizi geçmiş veri gerektirir).
- Google Maps API yerine TomTom (ücretsiz, kartsız; Google bu kullanımda ~240–500 $/ay).
- "Yapay (dummy) veri" B planı yerine gerçek yedek kaynaklar.
