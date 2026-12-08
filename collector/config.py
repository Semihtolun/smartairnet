"""
SmartAirNet — merkezi konfigürasyon.

Kota matematiği (TomTom ücretsiz katman: 2.500 tile-dışı istek/gün):
    Tier 1 (4 il)  × 96 çalışma/gün  =   384 istek/gün
    Tier 2 (77 il) × 24 çalışma/gün  = 1.848 istek/gün
    ----------------------------------------------------
    TOPLAM                              2.232 istek/gün   (kotanın %89'u)

Tier 2 saatlik: hava kalitesi ve meteoroloji de saatlik toplandığı için
analizde her il için aynı saate düşen trafik–hava–meteoroloji üçlüsü olur
(kısmi korelasyon bunu ister). Kalan ~270 istek, yeniden denemeler ve elle
tetiklenen turlar için pay. Tier 1'i sıklaştırmak ya da il eklemek bu payı
yer; önce hesabı güncelleyin.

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

TIER1_EVERY_MINUTES = 15    # odak iller: her çalışmada
TIER2_EVERY_MINUTES = 60    # diğer 77 il: saatte bir (kota hesabı yukarıda)
AIR_EVERY_MINUTES = 60      # hava kalitesi: saatlik (kaynak zaten saatlik güncellenir)
WEATHER_EVERY_MINUTES = 60  # meteoroloji: saatlik


# Bir grubun "zamanı geldi" sayılması için son toplamadan bu kadar dakika
# eksik geçmesi yeter (60 dk'lık grup 55. dakikada çalışabilir).
DUE_TOLERANCE_MINUTES = 5


def is_due(every_minutes: int, now, last_iso: str | None) -> bool:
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
    return now - last >= timedelta(minutes=every_minutes - DUE_TOLERANCE_MINUTES)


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
