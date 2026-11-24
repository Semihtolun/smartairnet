"""Open-Meteo — hava kalitesi (CAMS modeli) ve meteoroloji.

İki rolü var:

1. Hava kalitesi YEDEĞİ (B Planı). UHKİA'ya erişilemediğinde devreye girer.
   Araştırma önerisindeki "dummy/yapay veri" maddesinin yerini alır — sahte
   veri yerine gerçek bir alternatif kaynak kullanmak hakem karşısında
   savunulabilir tek seçenektir.

2. Meteoroloji KONTROL DEĞİŞKENİ. Bu zorunludur, opsiyonel değil.
   Kirletici konsantrasyonu rüzgâr hızından ve sınır tabakası yüksekliğinden
   trafikten daha güçlü etkilenir. Meteoroloji kontrol edilmeden hesaplanan
   trafik–kirlilik korelasyonu sahte korelasyondur.

API anahtarı gerektirmez. Tek çağrıda 1.000 koordinata kadar veri döner,
bu yüzden 81 il tek istekte alınır.
"""

import logging

from config import (
    AIR_VARS,
    OPENMETEO_AIR_URL,
    OPENMETEO_WEATHER_URL,
    WEATHER_VARS,
)
from sources.http import AuthError, get_json

log = logging.getLogger(__name__)


def _batch_params(provinces: list[dict], variables: list[str]) -> dict:
    return {
        "latitude": ",".join(str(p["lat"]) for p in provinces),
        "longitude": ",".join(str(p["lon"]) for p in provinces),
        "current": ",".join(variables),
        "timezone": "UTC",
    }


def _unpack(payload, provinces: list[dict], variables: list[str], prefix: str) -> list[dict]:
    """Open-Meteo çoklu konum yanıtını il kayıtlarına çevirir.

    Tek konum sorulduğunda API dict, çoklu konumda list döndürür — ikisini de
    aynı şekilde işleyebilmek için normalize ediyoruz.
    """
    if payload is None:
        return []
    items = payload if isinstance(payload, list) else [payload]
    out = []
    for province, item in zip(provinces, items):
        current = (item or {}).get("current") or {}
        rec = {"plate": province["plate"], "name": province["name"]}
        for var in variables:
            rec[var] = current.get(var)
        rec["_src"] = prefix
        out.append(rec)
    return out


def _safe_get(url: str, params: dict):
    try:
        return get_json(url, params=params)
    except AuthError as exc:
        log.error("Open-Meteo isteği reddedildi: %s", exc)
        return None


def fetch_air(provinces: list[dict]) -> list[dict]:
    payload = _safe_get(OPENMETEO_AIR_URL, _batch_params(provinces, AIR_VARS))
    recs = _unpack(payload, provinces, AIR_VARS, "open-meteo")
    log.info("Open-Meteo hava kalitesi: %s il", len(recs))
    return recs


def fetch_weather(provinces: list[dict]) -> list[dict]:
    payload = _safe_get(OPENMETEO_WEATHER_URL, _batch_params(provinces, WEATHER_VARS))
    recs = _unpack(payload, provinces, WEATHER_VARS, "open-meteo")
    log.info("Open-Meteo meteoroloji: %s il", len(recs))
    return recs
