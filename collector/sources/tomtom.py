"""TomTom Flow Segment Data — sayısal trafik yoğunluğu.

Haritadaki görsel trafik katmanı buradan GELMEZ; o, tarayıcıda çizilen
Flow Tiles katmanıdır (web/components/MapView.tsx). Bu modül yalnızca
analiz için sayısal örneklem toplar.

Yanıt alanları (servis sürümü 4):
    currentSpeed       seçilen noktadaki anlık ortalama hız
    freeFlowSpeed      ideal koşullarda beklenen hız
    currentTravelTime  anlık seyahat süresi (sn)
    freeFlowTravelTime ideal seyahat süresi (sn)
    confidence         0–1 arası veri kalitesi, 1 en yüksek
    frc                yol sınıfı (FRC0 otoyol … FRC6 yerel yol)
    roadClosure        yol kapalı mı
"""

import logging

from config import (
    TOMTOM_FLOW_SEGMENT_URL,
    TOMTOM_KEY,
    TOMTOM_ZOOM,
    TRAFFIC_MIN_CONFIDENCE,
)
from sources.http import AuthError, get_json

log = logging.getLogger(__name__)


def congestion_index(current_speed: float, free_flow_speed: float) -> float | None:
    """0 = tamamen akıcı, 1 = tamamen durmuş.

    Projenin bağımlı/bağımsız değişken tanımında kullanılacak ana trafik
    değişkeni budur. Hızlardan türetilir, çünkü ham hız şehirden şehire
    (hız limiti farkı nedeniyle) karşılaştırılamaz; oran karşılaştırılabilir.
    """
    if not free_flow_speed or free_flow_speed <= 0:
        return None
    idx = 1.0 - (current_speed / free_flow_speed)
    return round(max(0.0, min(1.0, idx)), 4)


def fetch_point(province: dict) -> dict | None:
    """Tek bir il için trafik örneklemi."""
    if not TOMTOM_KEY:
        log.warning("TOMTOM_API_KEY tanımlı değil, trafik toplama atlanıyor.")
        return None

    url = TOMTOM_FLOW_SEGMENT_URL.format(zoom=TOMTOM_ZOOM)
    data = get_json(
        url,
        params={
            "key": TOMTOM_KEY,
            "point": f"{province['lat']},{province['lon']}",
            "unit": "kmph",
        },
    )
    if not data or "flowSegmentData" not in data:
        return None

    d = data["flowSegmentData"]
    cur = d.get("currentSpeed")
    free = d.get("freeFlowSpeed")
    conf = d.get("confidence")

    return {
        "plate": province["plate"],
        "name": province["name"],
        "cur": cur,
        "free": free,
        "curTT": d.get("currentTravelTime"),
        "freeTT": d.get("freeFlowTravelTime"),
        "conf": conf,
        "frc": d.get("frc"),
        "closed": d.get("roadClosure", False),
        "idx": congestion_index(cur, free) if cur is not None else None,
        # Eşiğin altındaki kayıtlar silinmez, işaretlenir. Kaç kaydın elendiğini
        # raporlayabilmek için ham veri korunur (yöntem bölümünde bu sayı verilir).
        "low_conf": conf is not None and conf < TRAFFIC_MIN_CONFIDENCE,
    }


def fetch_many(provinces: list[dict]) -> list[dict]:
    out = []
    for p in provinces:
        try:
            rec = fetch_point(p)
        except AuthError:
            log.error("TomTom anahtarı geçersiz (401). TOMTOM_API_KEY değerini kontrol edin "
                      "— 32 karakterli olmalı. Trafik bu tur atlanıyor.")
            return []
        if rec:
            out.append(rec)
    log.info("Trafik: %s/%s il başarıyla alındı", len(out), len(provinces))
    return out
