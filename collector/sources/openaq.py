"""OpenAQ v3 — Türkiye'deki hava kalitesi izleme istasyonlarının ölçümleri.

Neden OpenAQ?
  OpenAQ, devletlerin resmî izleme ağlarının verisini toplayıp dokümante
  edilmiş bir API ile sunan açık kaynaklı bir platform. Türkiye'de ~406
  istasyon döndürüyor. UHKİA'nın yayımlanmamış uç noktalarını kazımaya
  kıyasla hukuki olarak net ve API'si kararlı (bir gün değişip kodu kırmaz).

  Verinin asıl sağlayıcısı her istasyonun `provider` alanında yazar. Raporda
  atıf yaparken o adı kullanın: `python collect.py --openaq-report`.

Kota (ücretsiz anahtar): dakikada 60, saatte 2.000 istek.
  - 1 istek: istasyon listesi (/v3/locations?iso=TR)
  - her aktif istasyon için 1 istek (/v3/locations/{id}/latest)
  Saatte bir çalıştırıldığında ~400 istek/saat → kotanın %20'si.
  İstekler arasına ~1.05 sn konur ki dakika sınırı hiç aşılmasın; bu yüzden
  bir tur ~7 dakika sürer. Bu normaldir.

Birimler:
  Projenin tüm eşikleri µg/m³ cinsindendir. OpenAQ bazı gazları ppm/ppb
  verebilir; bunlar 25 °C ve 1 atm'de µg/m³'e çevrilir:
      µg/m³ = ppb × M / 24.45      (M: molekül ağırlığı, g/mol)
"""

import logging
import math
import os
import time
from datetime import datetime, timedelta, timezone

import requests

from config import HTTP_TIMEOUT, PROVINCES, USER_AGENT

log = logging.getLogger(__name__)

API = "https://api.openaq.org/v3"
API_KEY = os.environ.get("OPENAQ_API_KEY", "")

# Bu süreden eski ölçümler "güncel" sayılmaz ve haritaya girmez.
MAX_AGE_HOURS = float(os.environ.get("OPENAQ_MAX_AGE_HOURS", "3"))

# Dakikada 60 istek sınırının altında kalmak için iki istek arası bekleme.
REQUEST_GAP_SECONDS = 1.05

# OpenAQ parametre adı → projenin iç adı
PARAM_MAP = {
    "pm10": "pm10",
    "pm25": "pm2_5",
    "no2": "nitrogen_dioxide",
    "so2": "sulphur_dioxide",
    "o3": "ozone",
    "co": "carbon_monoxide",
}

# Molekül ağırlıkları (g/mol) — ppm/ppb dönüşümü için
MOLAR_MASS = {
    "nitrogen_dioxide": 46.0055,
    "sulphur_dioxide": 64.066,
    "ozone": 47.997,
    "carbon_monoxide": 28.010,
}
MOLAR_VOLUME = 24.45  # L/mol, 25 °C ve 1 atm

POLLUTANTS = list(PARAM_MAP.values())

# Düşük maliyetli (ticari/vatandaş) sensör ağları. Resmî referans istasyonu
# DEĞİLDİR: haritada gösterilir ama il medyanına ve analize katılmaz.
# `--openaq-report` çıktısında yeni bir sensör sağlayıcısı görürseniz buraya ekleyin.
LOW_COST_PROVIDERS = {"airqoon", "airgradient", "purpleair", "sensor.community", "clarity"}


# ---------------------------------------------------------------------------
# HTTP — kota başlıklarını okuyan, 429'da bir dakika bekleyen istemci
# ---------------------------------------------------------------------------
_session = requests.Session()
_session.headers.update({"User-Agent": USER_AGENT, "Accept": "application/json"})
_last_request = 0.0


def _get(path: str, params: dict | None = None) -> dict | None:
    global _last_request
    if not API_KEY:
        return None

    for attempt in range(1, 4):
        wait = REQUEST_GAP_SECONDS - (time.monotonic() - _last_request)
        if wait > 0:
            time.sleep(wait)
        _last_request = time.monotonic()

        try:
            r = _session.get(
                f"{API}{path}",
                params=params,
                headers={"X-API-Key": API_KEY},
                timeout=HTTP_TIMEOUT,
            )
        except requests.RequestException as exc:
            log.warning("OpenAQ isteği başarısız (%s/3) %s: %s", attempt, path, exc)
            time.sleep(2 * attempt)
            continue

        if r.status_code == 401:
            log.error("OpenAQ anahtarı geçersiz (401). OPENAQ_API_KEY değerini kontrol edin.")
            return None
        if r.status_code == 429:
            # Belgelere göre: periyot bitene kadar bekle, üst üste deneme yapma.
            reset = int(r.headers.get("x-ratelimit-reset", "60") or 60)
            log.warning("OpenAQ kota sınırı (429) — %s sn bekleniyor", reset)
            time.sleep(reset + 1)
            continue
        if r.status_code == 404:
            return None
        if not r.ok:
            log.warning("OpenAQ %s döndü (%s/3): %s", r.status_code, attempt, path)
            time.sleep(2 * attempt)
            continue

        remaining = r.headers.get("x-ratelimit-remaining")
        if remaining is not None and remaining.isdigit() and int(remaining) < 5:
            log.info("OpenAQ dakikalık kota azaldı (%s kaldı), kısa ara veriliyor", remaining)
            time.sleep(10)
        return r.json()

    log.error("OpenAQ isteği 3 denemede de başarısız: %s", path)
    return None


# ---------------------------------------------------------------------------
# Yardımcılar
# ---------------------------------------------------------------------------
_FOLD = str.maketrans({
    "İ": "i", "I": "i", "ı": "i", "Ş": "s", "ş": "s", "Ğ": "g", "ğ": "g",
    "Ü": "u", "ü": "u", "Ö": "o", "ö": "o", "Ç": "c", "ç": "c", "Â": "a", "â": "a",
})


def _norm(s: str | None) -> str:
    """Karşılaştırma için sadeleştirir: 'İSTANBUL', 'Istanbul', 'istanbul' → 'istanbul'.

    Kaynak il adını Türkçe karakterli de karaktersiz de yazabilir
    ('Şanlıurfa' / 'Sanliurfa'); ikisi de aynı ile eşleşmelidir.
    """
    return (s or "").translate(_FOLD).lower().strip()


_PROVINCE_BY_NAME = {_norm(p["name"]): p for p in PROVINCES}


def _haversine_km(lat1, lon1, lat2, lon2) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def assign_province(locality: str | None, lat: float, lon: float) -> tuple[dict, str]:
    """İstasyonu bir ile bağlar.

    1. `locality` alanı bir il adıyla birebir eşleşiyorsa onu kullan.
    2. Yoksa en yakın il merkezini kullan.

    SINIRLAMA: İkinci yöntem il sınırına yakın istasyonlarda yanlış ile
    düşebilir (komşu ilin merkezi daha yakınsa). Doğrusu il sınırı
    poligonlarıyla nokta-içinde-poligon testidir; rapora bu sınırlamayı yazın.
    Hangi yöntemin kullanıldığı `province_method` alanında saklanır.
    """
    hit = _PROVINCE_BY_NAME.get(_norm(locality))
    if hit:
        return hit, "locality"
    nearest = min(PROVINCES, key=lambda p: _haversine_km(lat, lon, p["lat"], p["lon"]))
    return nearest, "nearest_center"


def to_ugm3(internal_name: str, value: float, units: str) -> float | None:
    """Değeri µg/m³'e çevirir. Bilinmeyen birimde None döner (veri atılır)."""
    u = (units or "").replace("µ", "u").replace("μ", "u").lower().strip()
    if u in ("ug/m3", "ug/m³"):
        return value
    if u in ("mg/m3", "mg/m³"):
        return value * 1000.0
    mm = MOLAR_MASS.get(internal_name)
    if mm is None:
        return None
    if u == "ppb":
        return value * mm / MOLAR_VOLUME
    if u == "ppm":
        return value * mm / MOLAR_VOLUME * 1000.0
    return None


def _parse_utc(s: str | None) -> datetime | None:
    if not s:
        return None
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        return None


# ---------------------------------------------------------------------------
# İstasyon listesi
# ---------------------------------------------------------------------------
def fetch_locations() -> list[dict]:
    """Türkiye'deki sabit istasyonlar ve sensörleri (sayfalı)."""
    out: list[dict] = []
    page = 1
    while True:
        data = _get("/locations", {"iso": "TR", "limit": 1000, "page": page})
        if not data:
            break
        results = data.get("results") or []
        out.extend(results)
        if len(results) < 1000:
            break
        page += 1
    # Mobil cihazları (araç üstü sensörler) dışarıda bırak: konumları sabit değil.
    out = [l for l in out if not l.get("isMobile")]
    log.info("OpenAQ: %s sabit istasyon listelendi", len(out))
    return out


def active_locations(locations: list[dict], now: datetime) -> list[dict]:
    """Son MAX_AGE_HOURS içinde veri göndermiş istasyonlar.

    Ölü istasyonlara istek atmak kotayı boşa harcar.
    """
    cutoff = now - timedelta(hours=MAX_AGE_HOURS)
    active = []
    for loc in locations:
        last = _parse_utc((loc.get("datetimeLast") or {}).get("utc"))
        if last is None or last >= cutoff:
            active.append(loc)
    log.info("OpenAQ: %s/%s istasyon son %s saatte veri göndermiş",
             len(active), len(locations), MAX_AGE_HOURS)
    return active


# ---------------------------------------------------------------------------
# Son ölçümler
# ---------------------------------------------------------------------------
def station_record(loc: dict, latest: list[dict], now: datetime) -> dict | None:
    """Bir istasyonun metadatası + son ölçümlerini projenin şemasına çevirir."""
    coords = loc.get("coordinates") or {}
    lat, lon = coords.get("latitude"), coords.get("longitude")
    if lat is None or lon is None:
        return None

    # sensör id → (iç ad, birim)
    sensors = {}
    for s in loc.get("sensors") or []:
        p = s.get("parameter") or {}
        internal = PARAM_MAP.get((p.get("name") or "").lower())
        if internal:
            sensors[s.get("id")] = (internal, p.get("units") or "")

    cutoff = now - timedelta(hours=MAX_AGE_HOURS)
    values: dict[str, float] = {}
    newest: datetime | None = None
    for m in latest:
        info = sensors.get(m.get("sensorsId"))
        if not info:
            continue
        internal, units = info
        ts = _parse_utc((m.get("datetime") or {}).get("utc"))
        if ts is None or ts < cutoff:
            continue  # bayat ölçüm
        val = m.get("value")
        if val is None or val < 0:
            continue  # negatif konsantrasyon fiziksel olarak imkânsız
        conv = to_ugm3(internal, float(val), units)
        if conv is None:
            continue
        values[internal] = round(conv, 2)
        newest = ts if newest is None or ts > newest else newest

    if not values:
        return None

    province, method = assign_province(loc.get("locality"), lat, lon)
    provider = (loc.get("provider") or {}).get("name") or ""
    rec = {
        "sensor_type": "low_cost" if provider.lower() in LOW_COST_PROVIDERS else "reference",
        "station_id": loc.get("id"),
        "station_name": loc.get("name"),
        "lat": round(lat, 5),
        "lon": round(lon, 5),
        "province": province["name"],
        "plate": province["plate"],
        "province_method": method,
        "provider": ((loc.get("provider") or {}).get("name")),
        "measured_at": newest.strftime("%Y-%m-%dT%H:%M:%SZ") if newest else None,
        "_src": "openaq",
    }
    for p in POLLUTANTS:
        rec[p] = values.get(p)
    return rec


def fetch_latest() -> list[dict]:
    """Tüm aktif istasyonların güncel ölçümleri."""
    if not API_KEY:
        log.info("OPENAQ_API_KEY tanımlı değil — OpenAQ atlanıyor.")
        return []

    now = datetime.now(timezone.utc)
    locations = active_locations(fetch_locations(), now)
    if not locations:
        return []

    started = time.monotonic()
    records = []
    for i, loc in enumerate(locations, 1):
        data = _get(f"/locations/{loc['id']}/latest", {"limit": 100})
        rec = station_record(loc, (data or {}).get("results") or [], now)
        if rec:
            records.append(rec)
        if i % 50 == 0:
            log.info("OpenAQ: %s/%s istasyon işlendi (%.0f sn)",
                     i, len(locations), time.monotonic() - started)

    log.info("OpenAQ: %s istasyondan güncel ölçüm alındı (%.0f sn)",
             len(records), time.monotonic() - started)
    return records


def provider_report() -> None:
    """Raporda atıf için: istasyonların veri sağlayıcılarını ve il dağılımını yazdırır."""
    if not API_KEY:
        print("\nHATA: OPENAQ_API_KEY tanımlı değil. Bu terminalde önce şunu çalıştırın:\n"
              '  $env:OPENAQ_API_KEY = "anahtarınız"')
        return
    locs = fetch_locations()
    if not locs:
        print("\nHATA: OpenAQ'dan istasyon listesi alınamadı. Yukarıdaki uyarı satırlarına "
              "bakın (401 = anahtar geçersiz, 429 = kota, bağlantı hatası = internet).")
        return
    providers: dict[str, int] = {}
    per_province: dict[str, int] = {}
    methods = {"locality": 0, "nearest_center": 0}
    for loc in locs:
        name = (loc.get("provider") or {}).get("name") or "(belirtilmemiş)"
        providers[name] = providers.get(name, 0) + 1
        c = loc.get("coordinates") or {}
        if c.get("latitude") is None:
            continue
        prov, method = assign_province(loc.get("locality"), c["latitude"], c["longitude"])
        per_province[prov["name"]] = per_province.get(prov["name"], 0) + 1
        methods[method] += 1

    print("\nVeri sağlayıcıları (raporda atıf için):")
    for k, v in sorted(providers.items(), key=lambda kv: -kv[1]):
        print(f"  {v:4d}  {k}")
    print(f"\nİl eşleştirme: {methods['locality']} istasyon il adıyla, "
          f"{methods['nearest_center']} istasyon en yakın il merkeziyle eşleşti.")
    missing = [p["name"] for p in PROVINCES if p["name"] not in per_province]
    print(f"\nİstasyonu olan il sayısı: {len(per_province)}/81")
    if missing:
        print("İstasyonu olmayan iller (haritada 'veri yok' görünecek): " + ", ".join(missing))
