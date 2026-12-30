"""
SmartAirNet — merkezi konfigürasyon.

Kota matematiği (TomTom Flow Segment Data ücretsiz katmanı: AYDA 20.000 istek,
docs.tomtom.com/pricing, Aralık 2026):
    81 il × 7 saat/gün × 31 gün  =  17.577 istek/ay   (kotanın %88'i)

Eski hesap "günde 2.500" idi; TomTom kotayı aylık 20.000'e indirmiş. 81 il
saatte bir (~58.000/ay) toplanınca kota 19 Aralık 2026'da bitti, trafik
durdu. Bu yüzden trafik yalnızca TRAFFIC_HOURS_TR saatlerinde toplanır:
sabah ve akşam zirvesi + öğle. Analiz trafiğin kirliliğe etkisini en çok bu
saatlerde görür; gece ve ara saatler bilerek atlanır. Kalan ~2.400 istek
yeniden denemeler ve elle tetiklenen turlar için pay. Saat eklemek ya da il
başına nokta eklemek bu payı yer; önce hesabı güncelleyin.

Open-Meteo (10.000 çağrı/gün, 5.000/saat): tek çağrıda 1.000 koordinata kadar
veri döndüğü için 81 il = 1 çağrı. Saatlik = 24 çağrı/gün.
"""

import json
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent

# --------------------------------------------------------------------------
# Çalışma takvimi
# --------------------------------------------------------------------------
# GitHub Actions bu toplayıcıyı 15 dakikada bir çağırır. Her kaynağın kendi
# periyodu vardır; `should_run` fonksiyonu hangi kaynağın bu turda çalışacağına
# karar verir. Böylece tek workflow ile farklı sıklıklar yönetilir.

# Trafik (81 il): yalnızca bu saatlerde, her saatte bir kez (Türkiye saati).
# Kota hesabı dosyanın başında; değiştirirken onu da güncelleyin.
TRAFFIC_HOURS_TR = (7, 8, 9, 13, 17, 18, 19)
AIR_EVERY_MINUTES = 60      # hava kalitesi: saatlik (kaynak zaten saatlik güncellenir)
WEATHER_EVERY_MINUTES = 60  # meteoroloji: saatlik


# Bir grubun "zamanı geldi" sayılması için son toplamadan bu kadar dakika
# eksik geçmesi yeter (60 dk'lık grup 55. dakikada çalışabilir).
DUE_TOLERANCE_MINUTES = 5

# Bir grup zaten toplanıyorsa, zamanı bu kadar dakika içinde gelecek gruplar
# da aynı tura katılır. Böylece trafik, hava ve meteoroloji aynı kayda düşer
# (analiz için gerekli). Yalnızca o tur başka bir grup için çalışıyorsa
# geçerlidir; tek başına erken toplama yaptırmaz, kota artmaz.
ALIGN_TOLERANCE_MINUTES = 20


def is_due(every_minutes: int, now, last_iso: str | None, tolerance: int = DUE_TOLERANCE_MINUTES) -> bool:
    """Grubun son toplanmasından beri periyot doldu mu?

    GitHub Actions zamanlanmış işleri */15 yazılsa da düzensiz ve seyrek
    başlatır (gözlenen: günde 2–3 kez, rastgele dakikalarda). Saat
    ızgarasına bakan `should_run` bu turların neredeyse hiçbirinde saatlik
    kaynakları çalıştırmıyordu. Bu fonksiyon dakikaya değil, verinin
    yaşına bakar: tur ne zaman gelirse gelsin, eskimiş grup toplanır.
    """
    if not last_iso:
        return True
    from datetime import datetime, timedelta

    last = datetime.strptime(last_iso, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=now.tzinfo)
    return now - last >= timedelta(minutes=every_minutes - tolerance)


def traffic_due(now, last_iso: str | None) -> bool:
    """Trafik bu turda toplanmalı mı?

    Türkiye saati TRAFFIC_HOURS_TR içindeyse ve trafik bu saat dilimi içinde
    henüz toplanmadıysa evet. Tetikleme 15 dakikada bir geldiği için saatin
    ilk turu toplar; o tur trafiği alamazsa (TomTom hatası) aynı saatin
    sonraki turu yeniden dener. Türkiye yaz saati uygulamadığı için sabit
    UTC+3 kullanılır (Windows'ta tzdata paketi gerekmesin diye).
    """
    from datetime import datetime, timedelta, timezone

    tr = timezone(timedelta(hours=3))
    now_tr = now.astimezone(tr)
    if now_tr.hour not in TRAFFIC_HOURS_TR:
        return False
    if not last_iso:
        return True
    last = datetime.strptime(last_iso, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    return last < now_tr.replace(minute=0, second=0, microsecond=0)


def should_run(every_minutes: int, now) -> bool:
    """Verilen periyodun bu çalışma anına denk gelip gelmediğini söyler.

    Yalnızca son toplama zamanları okunamadığında (ör. kimliksiz
    --dry-run) yedek olarak kullanılır; asıl karar `is_due`'dadır.
    """
    minutes_since_midnight = now.hour * 60 + now.minute
    # 15 dakikalık ızgaraya hizala (Actions birkaç dakika gecikmeli tetiklenebilir)
    slot = (minutes_since_midnight // 15) * 15
    return slot % every_minutes == 0


# --------------------------------------------------------------------------
# İller
# --------------------------------------------------------------------------
with open(BASE_DIR / "data" / "provinces.json", encoding="utf-8") as f:
    PROVINCES = json.load(f)

TIER1 = [p for p in PROVINCES if p["tier"] == 1]
TIER2 = [p for p in PROVINCES if p["tier"] == 2]

# --------------------------------------------------------------------------
# API anahtarları ve uç noktalar
# --------------------------------------------------------------------------
TOMTOM_KEY = os.environ.get("TOMTOM_API_KEY", "")

TOMTOM_FLOW_SEGMENT_URL = (
    "https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/{zoom}/json"
)
TOMTOM_ZOOM = 12  # 10–13 arası şehir içi arterler için uygundur

# Güven eşiği: TomTom'un `confidence` alanı 0–1 arasıdır, 1 en yüksek kalite.
# Bu eşiğin altındaki kayıtlar analize girmez (ön işleme adımında filtrelenir).
TRAFFIC_MIN_CONFIDENCE = 0.5

# WAQI (aqicn.org): güncel resmî PM10, yalnızca sitede gösterim (sources/waqi.py)
WAQI_TOKEN = os.environ.get("WAQI_TOKEN", "")

OPENMETEO_AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
OPENMETEO_WEATHER_URL = "https://api.open-meteo.com/v1/forecast"

AIR_VARS = ["pm10", "pm2_5", "nitrogen_dioxide", "sulphur_dioxide", "ozone", "carbon_monoxide"]
WEATHER_VARS = [
    "temperature_2m",
    "relative_humidity_2m",
    "wind_speed_10m",
    "wind_direction_10m",
    "precipitation",
    "pressure_msl",
    "boundary_layer_height",
]

# --------------------------------------------------------------------------
# UHKİA (T.C. Çevre, Şehircilik ve İklim Değişikliği Bakanlığı)
# --------------------------------------------------------------------------
# DİKKAT: UHKİA'nın dokümante edilmiş bir public API'si YOKTUR. Uç noktalar
# resmî ve halka açıktır ama yayımlanmamıştır. Bulmak için:
#
#   1. https://sim.csb.gov.tr/Services/AirQuality adresini aç
#   2. DevTools → Network → XHR sekmesi
#   3. Harita yüklenirken giden istekleri incele
#   4. İstasyon listesi ve ölçüm döndüren URL'leri aşağıya yaz
#
# Bu alanlar boşken toplayıcı UHKİA'yı atlar ve yalnızca Open-Meteo ile çalışır.
# Yani boru hattı ilk günden ayaktadır; UHKİA sonradan takılır.
UHKIA_STATIONS_URL = os.environ.get("UHKIA_STATIONS_URL", "")
UHKIA_LATEST_URL = os.environ.get("UHKIA_LATEST_URL", "")
UHKIA_ENABLED = bool(UHKIA_STATIONS_URL and UHKIA_LATEST_URL)

# --------------------------------------------------------------------------
# Firestore
# --------------------------------------------------------------------------
# Service account JSON'u base64 olarak FIREBASE_SERVICE_ACCOUNT ortam
# değişkenine koyun:  base64 -w0 serviceAccount.json
FIREBASE_SERVICE_ACCOUNT_B64 = os.environ.get("FIREBASE_SERVICE_ACCOUNT", "")

COLLECTION_SNAPSHOTS = "snapshots"
DOC_LATEST = "latest"
COLLECTION_STATS = "stats"

# Ham snapshot saklama süresi (gün). Bundan eskiler gecelik analizde
# günlük özete indirgenir ve silinir.
RAW_RETENTION_DAYS = 30

HTTP_TIMEOUT = 20
HTTP_RETRIES = 3
USER_AGENT = "SmartAirNet/1.0 (TUBITAK 2209-A akademik arastirma projesi)"
