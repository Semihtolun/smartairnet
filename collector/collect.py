"""SmartAirNet toplayıcı — giriş noktası.

GitHub Actions tarafından 15 dakikada bir çağrılır. Hangi kaynağın bu turda
çalışacağına verinin yaşı (config.is_due) ve trafik saatleri (config.traffic_due)
karar verir; böylece TomTom'un aylık kotası aşılmaz.

Yerel çalıştırma:
    cd collector
    pip install -r requirements.txt
    export TOMTOM_API_KEY=...
    export FIREBASE_SERVICE_ACCOUNT=$(base64 -w0 serviceAccount.json)
    python collect.py            # Firestore'a yazar
    python collect.py --dry-run  # yazmaz, çıktıyı ekrana basar
"""

import argparse
import json
import logging
import sys
from datetime import datetime, timezone

import aggregate
import config
from sources import openaq, openmeteo, tomtom, uhkia, waqi

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-7s  %(name)s  %(message)s",
)
log = logging.getLogger("collect")


def build_snapshot(now: datetime, force: bool = False, last: dict | None = None) -> dict:
    """Bu turda zamanı gelen kaynakları toplar.

    `last`: grup → son toplama zamanı (snapshots/latest.updated). Verilirse
    karar verinin yaşına göre (`config.is_due`), verilmezse saat ızgarasına
    göre (`config.should_run`) verilir.
    """
    payload: dict = {"sources": [], "collected": []}

    # Hava ve meteoroloji periyotla (saatte bir), trafik yalnızca belirli
    # saatlerde toplanır (config.TRAFFIC_HOURS_TR; TomTom'un aylık kotası).
    groups = {
        "air": config.AIR_EVERY_MINUTES,
        "weather": config.WEATHER_EVERY_MINUTES,
    }
    traffic_groups = ("traffic_focus", "traffic_all")
    if force:
        due_now = set(groups) | set(traffic_groups)
    elif last is not None:
        due_now = {g for g, every in groups.items() if config.is_due(every, now, last.get(g))}
        due_now |= {g for g in traffic_groups if config.traffic_due(now, last.get(g))}
        # Bir grup toplanıyorsa, zamanı yaklaşan hava/meteoroloji de katılsın:
        # hepsi aynı kayda düşer ve analiz trafik + kirletici + meteorolojiyi
        # aynı saatte bulur. Trafik bu yolla erken toplanmaz (kota).
        if due_now:
            due_now |= {
                g for g, every in groups.items()
                if config.is_due(every, now, last.get(g), config.ALIGN_TOLERANCE_MINUTES)
            }
    else:
        due_now = {g for g, every in groups.items() if config.should_run(every, now)}
        if config.should_run(60, now) and config.traffic_due(now, None):
            due_now |= set(traffic_groups)

    def due(group: str) -> bool:
        return group in due_now

    # --- Trafik (TomTom Flow Segment Data) -------------------------------
    traffic: list[dict] = []
    if due("traffic_focus"):
        got = tomtom.fetch_many(config.TIER1)
        if got:
            traffic += got
            payload["collected"].append("traffic_focus")
    if due("traffic_all"):
        got = tomtom.fetch_many(config.TIER2)
        if got:
            traffic += got
            payload["collected"].append("traffic_all")
    if traffic:
        payload["traffic"] = traffic
        payload["sources"].append("tomtom")

    # --- Hava kalitesi ----------------------------------------------------
    if due("air"):
        # Birincil: OpenAQ (resmî istasyon ölçümleri). Anahtar yoksa UHKİA
        # denenir; o da tanımlı değilse yalnızca model verisi kalır.
        stations = openaq.fetch_latest()
        if stations:
            payload["sources"].append("openaq")
        else:
            stations = uhkia.fetch_latest()
            if stations:
                payload["sources"].append("uhkia")
        if stations:
            payload["air_stations"] = stations

        # Open-Meteo her durumda toplanır: istasyonu olmayan illerde yedek,
        # olan illerde karşılaştırma verisi (ölçüm vs. model tahmini).
        air = openmeteo.fetch_air(config.PROVINCES)
        if air:
            payload["air_model"] = air
            payload["sources"].append("open-meteo-air")

        # Haritanın okuduğu il düzeyi özet (istasyon medyanı, yoksa model)
        if stations or air:
            payload["air_province"] = aggregate.by_province(stations or [], air or [])
            n_station = sum(1 for r in payload["air_province"] if r["source"] == "station")
            log.info("İl özeti: %s il istasyon ölçümüyle, %s ilde güncel ölçüm yok",
                     n_station, 81 - n_station)

        # Sitede gösterilen güncel resmî PM10 (24 saatlik ortalama) ve NO₂ (WAQI);
        # arşivi de dağıtılamaz: yalnızca `latest`e yazılır, geçmişe ve analize girmez.
        live, old = waqi.fetch_latest()
        if live:
            payload["sources"].append("waqi")
            low_cost = [s for s in stations or [] if s.get("sensor_type") == "low_cost"]
            payload["latest_only"] = {
                "air_stations": live + low_cost,
                "air_province": waqi.annotate(aggregate.by_province(live, []), live, old),
            }
        elif "air_province" in payload:
            # WAQI yanıt vermediyse önceki turun istasyonları güncelmiş gibi kalmasın
            payload["latest_only"] = {"air_stations": stations or []}

    # --- Meteoroloji (kontrol değişkeni) ----------------------------------
    if due("weather"):
        weather = openmeteo.fetch_weather(config.PROVINCES)
        if weather:
            payload["weather"] = weather
            payload["sources"].append("open-meteo-weather")

    return payload


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="Firestore'a yazma, ekrana bas")
    ap.add_argument("--force", action="store_true", help="Periyot kontrolünü atla, her kaynağı çek")
    ap.add_argument("--openaq-report", action="store_true",
                    help="Yalnızca OpenAQ istasyon/sağlayıcı raporunu yazdır, veri toplama")
    args = ap.parse_args()

    if args.openaq_report:
        openaq.provider_report()
        return 0

    now = datetime.now(timezone.utc)
    ts_iso = now.strftime("%Y-%m-%dT%H:%M:%SZ")

    # Her grubun en son ne zaman toplandığı (kimlik yoksa saat ızgarasına düşer)
    last = None
    if not args.force:
        try:
            from firestore_client import read_updated

            last = read_updated()
            log.info("Son toplamalar: %s", last or "kayıt yok")
        except Exception as err:  # kimliksiz dry-run, ağ hatası…
            log.warning("Son toplama zamanları okunamadı (%s); saat ızgarası kullanılıyor.", err)

    payload = build_snapshot(now, force=args.force, last=last)

    if not payload.get("sources"):
        log.info("Bu turda çalışacak kaynak yok (%s) — çıkılıyor.", ts_iso)
        return 0

    counts = {k: len(v) for k, v in payload.items()
              if isinstance(v, list) and k not in ("sources", "collected")}
    log.info("Toplanan: %s | kaynaklar: %s", counts, payload["sources"])

    if args.dry_run:
        for r in (payload.get("latest_only") or {}).get("air_province", []):
            if r["source"]:
                log.info("Hava (%s): %s PM10 %s NO2 %s (%s istasyon, %s)", r["source"], r["name"], r["pm10"], r["nitrogen_dioxide"], r["station_count"], r["measured_at"])
        print(json.dumps({"ts": ts_iso, **payload}, ensure_ascii=False, indent=2)[:4000])
        return 0

    from firestore_client import write_snapshot  # geç import: dry-run kimlik istemesin

    write_snapshot(ts_iso, payload)
    return 0


if __name__ == "__main__":
    sys.exit(main())
