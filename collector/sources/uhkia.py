"""UHKİA — Ulusal Hava Kalitesi İzleme Ağı (sim.csb.gov.tr).

Projenin BİRİNCİL hava kalitesi kaynağı. Bilimsel olarak doğru tercih:
gerçek istasyon ölçümü, model tahmini değil.

Uyarı: UHKİA'nın dokümante edilmiş bir public API'si yoktur. Uç noktalar
resmî ve halka açıktır ama yayımlanmamıştır; bu yüzden URL'ler koda gömülü
değil, ortam değişkeninden okunur (config.py'deki açıklamaya bakın).

`normalize` fonksiyonu kasıtlı olarak esnek yazılmıştır: gerçek alan adlarını
DevTools'tan öğrendikten sonra FIELD_MAP sözlüğünü güncellemeniz yeterli,
başka hiçbir yere dokunmanız gerekmez.

Hukuki not: istek aralığını saatlik tutun (kaynak zaten saatlik güncellenir),
robots.txt ve kullanım şartlarına uyun, sitede kaynağı açıkça belirtin.
"""

import logging

from config import UHKIA_ENABLED, UHKIA_LATEST_URL, UHKIA_STATIONS_URL
from sources.http import get_json

log = logging.getLogger(__name__)

# DevTools'ta gördüğünüz gerçek alan adlarını soldaki anahtarlara yazın.
# Sağdaki isimler projenin iç şemasıdır, değiştirmeyin.
FIELD_MAP = {
    "Id": "station_id",
    "Name": "station_name",
    "Latitude": "lat",
    "Longitude": "lon",
    "City": "province",
    "AQI": "aqi",
    "PM10": "pm10",
    "PM25": "pm2_5",
    "NO2": "nitrogen_dioxide",
    "SO2": "sulphur_dioxide",
    "O3": "ozone",
    "CO": "carbon_monoxide",
}


def _pick(raw: dict, wanted: str):
    """Alan adını hem FIELD_MAP üzerinden hem doğrudan arar."""
    for src, dst in FIELD_MAP.items():
        if dst == wanted and src in raw:
            return raw[src]
    return raw.get(wanted)


def normalize(raw: dict) -> dict:
    rec = {target: _pick(raw, target) for target in FIELD_MAP.values()}
    rec["_src"] = "uhkia"
    return rec


def fetch_stations() -> list[dict]:
    """İstasyon metadatası: koordinat, il, istasyon tipi.

    İstasyon tipi önemlidir — 'trafik istasyonu' ile 'kentsel arka plan
    istasyonu' aynı şey değildir, analizde karıştırmayın.
    """
    if not UHKIA_ENABLED:
        return []
    payload = get_json(UHKIA_STATIONS_URL)
    if payload is None:
        return []
    items = payload if isinstance(payload, list) else payload.get("objects", payload.get("data", []))
    return [normalize(i) for i in items]


def fetch_latest() -> list[dict]:
    """Tüm istasyonların güncel ölçümleri — tercihen tek toplu çağrıda.

    DevTools'ta istasyonları TEK çağrıda döndüren uç noktayı arayın.
    İstasyon başına ayrı çağrı yapmak 365 istek demektir; toplu uç nokta
    varken bunu yapmayın.
    """
    if not UHKIA_ENABLED:
        log.info("UHKİA uç noktaları tanımlı değil — Open-Meteo yedeğiyle devam ediliyor.")
        return []
    payload = get_json(UHKIA_LATEST_URL)
    if payload is None:
        return []
    items = payload if isinstance(payload, list) else payload.get("objects", payload.get("data", []))
    recs = [normalize(i) for i in items]
    log.info("UHKİA: %s istasyon alındı", len(recs))
    return recs
