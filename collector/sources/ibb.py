"""İstanbul'un resmî saatlik hava ölçümleri — İBB Açık Veri Portalı.

Kaynak: İstanbul Büyükşehir Belediyesi, "Hava Kalitesi İstasyon Ölçüm
Sonuçları Web Servisi" (data.ibb.gov.tr), İBB Açık Veri Lisansı: kaynak
gösterilerek kullanılır. Anahtar gerektirmez.

Bakanlık verisiyle aynı ölçüm: Aksaray istasyonunda 9–16 Aralık 2026 arası
saat saat karşılaştırıldı; PM10 166 saatin 165'inde, NO₂ 167'nin 166'sında
aynı, saat kayması yok. Bu yüzden `reference` (resmî) sayılır.

Yalnızca İstanbul. Servis PM2.5 vermiyor. StartDate/EndDate TAM SAAT olmalı;
dakikalı tarih gönderilirse satırlar gelir ama bütün değerler boş olur.
"""

import logging
import re
import time
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sources.http import get_json

log = logging.getLogger(__name__)

API = "https://api.ibb.gov.tr/havakalitesi/OpenDataPortalHandler"
TR = ZoneInfo("Europe/Istanbul")
PLATE, PROVINCE = 34, "İstanbul"
MAX_AGE_HOURS = 3
REQUEST_GAP_SECONDS = 0.2

PARAM_MAP = {
    "PM10": "pm10",
    "NO2": "nitrogen_dioxide",
    "SO2": "sulphur_dioxide",
    "O3": "ozone",
    "CO": "carbon_monoxide",
}


def stations() -> list[dict]:
    """Sabit istasyonlar. 'Mobil' istasyonun yeri değişir, dışarıda bırakılır."""
    out = []
    for s in get_json(f"{API}/GetAQIStations") or []:
        m = re.match(r"POINT \(([\d.]+) ([\d.]+)\)", s.get("Location") or "")
        name = (s.get("Name") or "").strip()
        if m and name and name.lower() != "mobil":
            out.append({"id": s["Id"], "name": name, "lon": float(m[1]), "lat": float(m[2])})
    return out


def hourly(station_id: str, start: datetime, end: datetime) -> list[tuple[datetime, dict]]:
    """[start, end] arası (zaman, {kirletici: µg/m³}); tamamen boş saatler atlanır."""
    fmt = lambda t: t.astimezone(TR).replace(minute=0, second=0, microsecond=0).strftime("%d.%m.%Y %H:%M:%S")
    rows = get_json(f"{API}/GetAQIByStationId",
                    {"StationId": station_id, "StartDate": fmt(start), "EndDate": fmt(end)}) or []
    out = []
    for r in rows:
        c = r.get("Concentration") or {}
        vals = {ours: float(c[theirs]) for theirs, ours in PARAM_MAP.items()
                if c.get(theirs) is not None and c[theirs] >= 0}
        if vals:
            out.append((datetime.fromisoformat(r["ReadTime"][:19]).replace(tzinfo=TR), vals))
    return sorted(out, key=lambda x: x[0])


def fetch_latest() -> list[dict]:
    """Her istasyonun son ölçümü, projenin istasyon şemasında."""
    now = datetime.now(timezone.utc)
    sts = stations()
    records = []
    for s in sts:
        rows = hourly(s["id"], now - timedelta(hours=MAX_AGE_HOURS), now)
        time.sleep(REQUEST_GAP_SECONDS)
        if not rows:
            continue
        ts, vals = rows[-1]
        records.append({
            "sensor_type": "reference",
            "station_id": s["id"],
            "station_name": s["name"],
            "lat": round(s["lat"], 5),
            "lon": round(s["lon"], 5),
            "province": PROVINCE,
            "plate": PLATE,
            "province_method": "source",
            "provider": "İBB",
            "measured_at": ts.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "_src": "ibb",
            "pm2_5": None,
            **{p: vals.get(p) for p in PARAM_MAP.values()},
        })
    log.info("İBB: %s/%s istasyondan güncel ölçüm alındı", len(records), len(sts))
    return records
