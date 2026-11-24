"""İstasyon ölçümlerini il düzeyine indirger.

Kural:
  - İlde güncel ölçüm veren istasyon varsa → o istasyonların MEDYANI.
    Medyan, tek bir arızalı/aykırı istasyonun il değerini bozmasını önler.
    Kaynaklar KARIŞTIRILMAZ: istasyonların ölçmediği bir kirletici için
    model değeri eklenmez, boş bırakılır.
  - İlde istasyon yoksa → Open-Meteo (CAMS) model tahmini, `source: "model"`
    olarak açıkça işaretlenir. Haritada bu iller ayrıca belirtilir.

Bu ayrım bilimsel olarak önemlidir: ölçüm ile model tahmini aynı şey değildir
ve sitede/raporda ayrı gösterilmelidir.
"""

from statistics import median

from config import PROVINCES

# False: istasyonu olmayan illerde model tahmini GÖSTERİLMEZ, il "veri yok"
# olarak kalır. Proje yalnızca ölçüm verisiyle çalışır. Model verisi yine
# de `air_model` alanında saklanır (ölçüm ile model karşılaştırması için),
# ama haritaya ve il özetine girmez.
MODEL_FALLBACK = False

POLLUTANTS = ["pm10", "pm2_5", "nitrogen_dioxide", "sulphur_dioxide", "ozone", "carbon_monoxide"]


def by_province(stations: list[dict], model: list[dict]) -> list[dict]:
    model_by_plate = {m["plate"]: m for m in model}
    stations_by_plate: dict[int, list[dict]] = {}
    for s in stations:
        # Düşük maliyetli sensörler il değerine katılmaz (yalnızca haritada görünür).
        if s.get("sensor_type") == "low_cost":
            continue
        if s.get("plate"):
            stations_by_plate.setdefault(s["plate"], []).append(s)

    out = []
    for p in PROVINCES:
        rec = {"plate": p["plate"], "name": p["name"]}
        group = stations_by_plate.get(p["plate"], [])

        if group:
            for pol in POLLUTANTS:
                vals = [s[pol] for s in group if s.get(pol) is not None]
                rec[pol] = round(median(vals), 2) if vals else None
            rec["source"] = "station"
            rec["station_count"] = len(group)
        elif not MODEL_FALLBACK:
            for pol in POLLUTANTS:
                rec[pol] = None
            rec["source"] = None
            rec["station_count"] = 0
        else:
            m = model_by_plate.get(p["plate"], {})
            for pol in POLLUTANTS:
                rec[pol] = m.get(pol)
            rec["source"] = "model" if m else None
            rec["station_count"] = 0

        out.append(rec)
    return out
