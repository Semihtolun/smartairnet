"""Resmî istasyonların güncel PM10 ve NO₂ değeri — WAQI (aqicn.org) üzerinden.

Kaynak ağ: Bakanlığın Ulusal Hava Kalitesi İzleme Ağı; WAQI yeniden yayınlar.

WAQI µg/m³ değil ABD EPA indeksi verir; burada geri çevrilir. PM10 O ANKİ
ölçüm DEĞİL, son 24 saatin ortalamasıdır. 30 Aralık 2026'da İstanbul'da İBB'nin
gerçek ölçümüyle karşılaştırıldı: 13 istasyonun 12'sinde fark 24 saatlik
ortalamaya göre 2 µg/m³'ten az, saatlik değere göre ortanca 13 µg/m³. Bu yüzden
her kayıt `avg: "24h"` taşır ve sitede böyle yazılır; analize girmez.

NO₂ ise saatlik değerdir. İndeks ppb ile hesaplanır; WAQI ppb'ye 0 °C'deki
katsayıyla (2,05 µg/m³) geçiyor. Bu katsayıyla 13 İBB istasyonunda iki ayrı saatte
26 değerin 25'inde fark 2 µg/m³'ten az; 20 °C katsayısıyla (1,91) hep %7 düşük.
Ankara Törekent'te Bakanlığın Excel'iyle de tuttu (30 Aralık 2026 17:00: NO₂ 79,1 / 79,6;
PM10 24 saatlik ortalama 13,0 / 13,0).

Öteki gazlar alınmaz: SO₂ yalnızca çok düşük değerlerde denendi, O₃ ve CO denenmedi.
`avg: "24h"` yalnızca PM10 içindir; sitedeki yazılar lib/havaKaynagi.ts'ten gelir.

Kullanım şartları (aqicn.org/api): WAQI'ye ve kaynak ağa atıf zorunlu; veri
arşiv olarak yeniden dağıtılamaz. Bu yüzden yalnızca `snapshots/latest`e yazılır
(collect.py, `latest_only`), geçmiş kaydına girmez.
"""

import json
import logging
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from config import BASE_DIR, PROVINCES, WAQI_TOKEN
from sources.http import AuthError, get_json
from sources.openaq import _norm

log = logging.getLogger(__name__)

API = "https://api.waqi.info"
BOUNDS = "35.7,25.6,42.2,44.9"  # Türkiye'yi içine alan kutu (güney, batı, kuzey, doğu)
NETWORK = "havaizleme"          # yalnızca Bakanlığın ağı; vatandaş sensörleri girmez
WORKERS = 10
# WAQI bütün istasyonları birlikte, düzensiz yeniliyor: gecikme çoğu zaman 3–4 saat,
# 30 Aralık 2026 akşamı 5 saat 40 dakikayı geçti. Sınır 6 saat olsaydı harita bir anda
# boşalırdı. Değer 24 saatlik ortalama olduğundan 12 saat makul.
MAX_AGE_HOURS = 12
# NO₂ saatlik değerdir, daha çabuk eskir
NO2_MAX_AGE_HOURS = 6
# Güncel istasyonu olmayan ilde son PM10 bu yaşa kadar "son ölçüm" olarak gösterilir
OLD_MAX_AGE_HOURS = 7 * 24
NAME_TOLERANCE_KM = 15

# EPA PM10 kesme noktaları: (µg/m³ alt, üst, indeks alt, üst)
PM10_BREAKPOINTS = [
    (0, 54, 0, 50), (55, 154, 51, 100), (155, 254, 101, 150),
    (255, 354, 151, 200), (355, 424, 201, 300), (425, 604, 301, 500),
]

# EPA NO₂ kesme noktaları: (ppb alt, üst, indeks alt, üst)
NO2_BREAKPOINTS = [
    (0, 53, 0, 50), (54, 100, 51, 100), (101, 360, 101, 150),
    (361, 649, 151, 200), (650, 1249, 201, 300), (1250, 2049, 301, 500),
]
NO2_UG_PER_PPB = 2.05

# Sadeleştirilmiş sınırlar yüzünden komşu ile düşen istasyonlar
PLATE_FIX = {"tuzla": 34}


def _from_index(index, breakpoints: list) -> float | None:
    """EPA indeksi → derişim. Tablonun dışındaki (0–500) değer arızadır: None."""
    if not isinstance(index, (int, float)) or not 0 <= index <= 500:
        return None
    for c_lo, c_hi, i_lo, i_hi in breakpoints:
        if index <= i_hi:
            return (max(index, i_lo) - i_lo) / (i_hi - i_lo) * (c_hi - c_lo) + c_lo
    return None


def pm10_from_index(index) -> float | None:
    v = _from_index(index, PM10_BREAKPOINTS)
    return None if v is None else round(v, 1)


def no2_from_index(index) -> float | None:
    v = _from_index(index, NO2_BREAKPOINTS)
    return None if v is None else round(v * NO2_UG_PER_PPB, 1)


def _rings(g) -> list:
    if isinstance(g, dict):
        return _rings(g.get("coordinates") or g.get("geometry"))
    return [g] if isinstance(g[0][0], (int, float)) else [r for x in g for r in _rings(x)]


def _borders() -> dict[int, list]:
    path = BASE_DIR.parent / "web" / "data" / "il-sinirlari.json"
    return {int(k): _rings(v) for k, v in json.loads(path.read_text(encoding="utf-8")).items()}


def _inside(lon: float, lat: float, rings: list) -> bool:
    hit = False
    for ring in rings:
        for (x1, y1, *_), (x2, y2, *_) in zip(ring, ring[1:] + ring[:1]):
            if (y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1:
                hit = not hit
    return hit


def _distance_km(lon: float, lat: float, rings: list) -> float:
    return 111 * min(((lon - p[0]) * 0.78) ** 2 + (lat - p[1]) ** 2 for r in rings for p in r) ** 0.5


def province_of(name: str, lat: float, lon: float, borders: dict[int, list]) -> int:
    """Önce istasyon adındaki il (yakınsa), sonra il sınırı, sonra en yakın il."""
    words = _norm(re.sub(r"[()]", " ", name)).split()
    first = words[0] if words else ""
    if first in PLATE_FIX:
        return PLATE_FIX[first]
    inside = next((k for k, r in borders.items() if _inside(lon, lat, r)), None)
    named = next((p["plate"] for p in PROVINCES if _norm(p["name"]) == first), None)
    if named and (named == inside or _distance_km(lon, lat, borders[named]) <= NAME_TOLERANCE_KM):
        return named
    return inside or min(borders, key=lambda k: _distance_km(lon, lat, borders[k]))


def _record(station: dict, borders: dict[int, list], now: datetime) -> dict | None:
    data = get_json(f"{API}/feed/@{station['uid']}/", {"token": WAQI_TOKEN})
    d = (data or {}).get("data")
    if (data or {}).get("status") != "ok" or not isinstance(d, dict):
        return None
    if not any(NETWORK in (a.get("url") or "") or "Ulusal Hava" in (a.get("name") or "")
               for a in d.get("attributions") or []):
        return None
    name = re.sub(r",?\s*(Turkey|Türkiye)\s*$", "", station["station"]["name"]).strip()
    index = lambda k: ((d.get("iaqi") or {}).get(k) or {}).get("v")
    pm10, no2 = pm10_from_index(index("pm10")), no2_from_index(index("no2"))
    iso = (d.get("time") or {}).get("iso")
    # "Seyyar" istasyonun yeri değişir, ili belli değildir
    if not iso or _norm(name).startswith("seyyar"):
        return None
    measured = datetime.fromisoformat(iso)
    age_hours = (now - measured).total_seconds() / 3600
    if age_hours > NO2_MAX_AGE_HOURS:
        no2 = None
    if age_hours > OLD_MAX_AGE_HOURS or (pm10 is None and no2 is None):
        return None
    plate = province_of(name, station["lat"], station["lon"], borders)
    return {
        "sensor_type": "reference",
        "station_id": f"waqi-{station['uid']}",
        "station_name": name,
        "lat": round(station["lat"], 5),
        "lon": round(station["lon"], 5),
        "province": next(p["name"] for p in PROVINCES if p["plate"] == plate),
        "plate": plate,
        "provider": "WAQI",
        "measured_at": measured.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "avg": "24h",
        "pm10": pm10,
        "nitrogen_dioxide": no2,
        "_old": age_hours > MAX_AGE_HOURS,
    }


def fetch_latest() -> tuple[list[dict], list[dict]]:
    """(güncel, eski) istasyonlar, projenin istasyon şemasında.

    Eski: son PM10'u 12 saat – 7 gün önce. Haritada istasyon olarak gösterilmez,
    yalnızca güncel istasyonu olmayan ilin "son ölçüm"ü olur (`annotate`).
    """
    if not WAQI_TOKEN:
        log.warning("WAQI_TOKEN tanımlı değil, güncel hava ölçümü atlanıyor.")
        return [], []
    try:
        data = get_json(f"{API}/v2/map/bounds", {"latlng": BOUNDS, "networks": "all", "token": WAQI_TOKEN})
        if (data or {}).get("status") != "ok":
            log.error("WAQI istasyon listesi alınamadı: %s", (data or {}).get("data"))
            return [], []
        listed = [s for s in data["data"] if re.search(r"Turkey|Türkiye", s["station"]["name"])]
        borders, now = _borders(), datetime.now(timezone.utc)
        with ThreadPoolExecutor(WORKERS) as pool:
            records = [r for r in pool.map(lambda s: _record(s, borders, now), listed) if r]
    except AuthError:
        log.error("WAQI anahtarı reddedildi. WAQI_TOKEN değerini kontrol edin.")
        return [], []
    old = [r for r in records if r.pop("_old")]
    old_ids = {r["station_id"] for r in old}
    records = [r for r in records if r["station_id"] not in old_ids]
    log.info("WAQI: %s/%s istasyondan güncel değer, %s il (PM10 %s il, NO2 %s il)", len(records), len(listed),
             *(len({r["plate"] for r in records if any(r[k] is not None for k in keys)})
               for keys in (("pm10", "nitrogen_dioxide"), ("pm10",), ("nitrogen_dioxide",))))
    return records, old


def annotate(provinces: list[dict], stations: list[dict], old: list[dict]) -> list[dict]:
    """İl kayıtlarına ortalama süresini ve en son ölçüm zamanını ekler.

    Güncel istasyonu olmayan ile en yeni eski ölçümü `source: "station_old"` ile yazar.
    "station" DEĞİLDİR: sıralamaya, il sayısına ve paylaşım görseline girmez.
    """
    latest: dict[int, str] = {}
    for s in stations:
        latest[s["plate"]] = max(latest.get(s["plate"], ""), s["measured_at"])
    last_old = {s["plate"]: s for s in sorted(old, key=lambda s: s["measured_at"])}
    out = []
    for r in provinces:
        if r["plate"] in latest:
            r = {**r, "avg": "24h", "measured_at": latest[r["plate"]]}
        elif r["plate"] in last_old:
            s = last_old[r["plate"]]
            r = {**r, "pm10": s["pm10"], "source": "station_old", "station_count": 1,
                 "avg": "24h", "measured_at": s["measured_at"]}
        out.append(r)
    return out
