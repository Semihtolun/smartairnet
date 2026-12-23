"""SmartAirNet analiz katmanı — Pandas.

Araştırma önerisindeki Hedef 2 ve Hedef 3'ün karşılığı:
  - eksik/hatalı/tutarsız veri temizleme
  - aykırı değer tespiti (IQR)
  - tanımlayıcı istatistik: ortalama, medyan, maks, min
  - zaman serisi eğilimi
  - trafik–hava kirliliği ilişkisi

METODOLOJİK UYARI — en önemli kısım:

Ham Pearson korelasyonu bu projede YANILTICIDIR. Kirletici konsantrasyonu
rüzgâr hızından ve sınır tabakası yüksekliğinden trafikten daha güçlü
etkilenir. Rüzgârsız bir günde kirlilik tavan yapar, trafik sabit kalsa bile.
Meteoroloji kontrol edilmezse bulunan trafik–kirlilik ilişkisi sahte
korelasyondur ve hakem bunu ilk soruda yakalar.

Bu yüzden `partial_correlation` fonksiyonu rüzgâr hızı, sıcaklık ve sınır
tabakası yüksekliğini kontrol ederek trafiğin NET etkisini ayırır. Raporda
hem ham hem kısmi korelasyonu verin; aradaki fark bulgunuzun kendisidir.

Çalıştırma:
    PYTHONPATH=../collector python analyze.py --days 7 --figures
"""

import argparse
import json
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd

logging.basicConfig(level=logging.INFO, format="%(levelname)-7s %(message)s")
log = logging.getLogger("analyze")

# Meteorolojik kontrol değişkenleri
CONTROLS = ["wind_speed_10m", "temperature_2m", "boundary_layer_height"]

# İncelenen kirleticiler
POLLUTANTS = ["pm10", "pm2_5", "nitrogen_dioxide", "sulphur_dioxide", "ozone"]

TRAFFIC_MIN_CONFIDENCE = 0.5

# Trafik ölçüm noktası taşınan iller (CLAUDE.md, karar 16). Öncesi başka bir
# yoldan ölçüldüğü için bu tarihten önceki trafik analize alınmaz.
NOKTA_DEGISIMI = {
    "2026-12-08T15:05Z": [2, 3, 11, 13, 18, 29, 41, 47, 49, 50, 53, 57, 60, 62, 66, 67, 71, 75],
    "2026-12-10T20:47Z": [7, 10, 34, 37, 43, 59, 69, 70, 74, 80],
}


# ---------------------------------------------------------------------------
# 1. Snapshot'ları düz tabloya çevirme
# ---------------------------------------------------------------------------
def snapshots_to_frame(snapshots: list[dict]) -> pd.DataFrame:
    """İç içe snapshot dokümanlarını il × zaman uzun formatına açar."""
    rows = []
    for snap in snapshots:
        ts = pd.to_datetime(snap["ts"], utc=True)

        by_plate: dict[int, dict] = {}

        for rec in snap.get("traffic", []):
            d = by_plate.setdefault(rec["plate"], {"plate": rec["plate"], "name": rec.get("name")})
            d["congestion"] = rec.get("idx")
            d["current_speed"] = rec.get("cur")
            d["free_flow_speed"] = rec.get("free")
            d["confidence"] = rec.get("conf")
            d["frc"] = rec.get("frc")
            d["road_closed"] = rec.get("closed")

        for rec in snap.get("air_model", []):
            d = by_plate.setdefault(rec["plate"], {"plate": rec["plate"], "name": rec.get("name")})
            for p in POLLUTANTS + ["carbon_monoxide"]:
                if rec.get(p) is not None:
                    d[p] = rec[p]
            d["air_source"] = "open-meteo"

        # UHKİA istasyonları il bazına indirgenir (bir ilde birden çok
        # istasyon olabilir → ortalama alınır, istasyon sayısı saklanır).
        stations = snap.get("air_stations", [])
        if stations:
            sdf = pd.DataFrame(stations)
            if "province" in sdf.columns:
                agg = sdf.groupby("province")[
                    [c for c in POLLUTANTS if c in sdf.columns]
                ].mean()
                counts = sdf.groupby("province").size()
                for province, srow in agg.iterrows():
                    match = [k for k, v in by_plate.items() if v.get("name") == province]
                    if match:
                        d = by_plate[match[0]]
                        for p, val in srow.items():
                            d[f"{p}_station"] = val
                        d["station_count"] = int(counts[province])

        for rec in snap.get("weather", []):
            d = by_plate.setdefault(rec["plate"], {"plate": rec["plate"], "name": rec.get("name")})
            for v in rec:
                if v not in ("plate", "name", "_src"):
                    d[v] = rec[v]

        for d in by_plate.values():
            d["ts"] = ts
            rows.append(d)

    df = pd.DataFrame(rows)
    if df.empty:
        return df
    return df.sort_values(["plate", "ts"]).reset_index(drop=True)


def to_hourly(df: pd.DataFrame) -> pd.DataFrame:
    """Her il için saat başına TEK satır.

    Toplayıcı veri gruplarını her zaman aynı turda yazmaz: trafik ile hava
    bir kayıtta, meteoroloji birkaç dakika sonraki kayıtta olabilir. Kayıt
    kayıt bakılırsa hiçbir satırda trafik + kirletici + meteoroloji birlikte
    bulunmaz ve kısmi korelasyon "0 gözlem" der (Aralık 2026'da böyle oldu).
    Aynı saatin ölçümleri birleştirilir: sayılar ortalanır, diğerleri ilk
    dolu değerden alınır. Gecikmeli korelasyon da artık satır değil saat sayar.
    """
    if df.empty:
        return df
    out = df.copy()
    out["ts"] = pd.to_datetime(out["ts"], utc=True).dt.floor("h")
    cols = [c for c in out.columns if c not in ("plate", "ts")]
    num = [c for c in cols if pd.api.types.is_numeric_dtype(out[c]) and not pd.api.types.is_bool_dtype(out[c])]
    other = [c for c in cols if c not in num]
    g = out.groupby(["plate", "ts"], sort=True)
    hourly = g[num].mean()
    if other:
        hourly = hourly.join(g[other].first())
    return hourly.reset_index()


def drop_old_points(df: pd.DataFrame) -> pd.DataFrame:
    """Ölçüm noktası taşınmadan önceki trafiği siler (kirletici ve hava kalır)."""
    out = df.copy()
    cols = [c for c in ("congestion", "current_speed", "free_flow_speed", "confidence") if c in out.columns]
    ts = pd.to_datetime(out["ts"], utc=True)
    for tarih, iller in NOKTA_DEGISIMI.items():
        out.loc[out["plate"].isin(iller) & (ts < pd.Timestamp(tarih)), cols] = np.nan
    return out


def use_measurements(df: pd.DataFrame, olcum: pd.DataFrame) -> pd.DataFrame:
    """Model kirleticilerini ATAR, yerine Bakanlık ölçümlerini koyar.

    Ölçümü olmayan il ve saatler düşer: boşluk modelle doldurulmaz (karar 1).
    """
    drop = [c for c in df.columns
            if c in POLLUTANTS + ["carbon_monoxide", "air_source", "station_count"] or c.endswith("_station")]
    return df.drop(columns=drop).merge(olcum, on=["plate", "ts"], how="inner")


# ---------------------------------------------------------------------------
# 2. Temizleme (Hedef 2)
# ---------------------------------------------------------------------------
def clean(df: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """Temizler ve NE KADAR veri elendiğini raporlar.

    Elenen kayıt sayısını raporlamak zorunludur — yöntem bölümünde
    "aykırı değerler düzeltilecektir" demek yetmez, kaç tanesinin elendiğini
    sayıyla vermeniz gerekir.
    """
    report = {"input_rows": len(df)}
    out = df.copy()

    # Düşük güvenli trafik kayıtlarını NaN'a çevir (silme — sayılabilsin)
    if "confidence" in out.columns:
        low = out["confidence"] < TRAFFIC_MIN_CONFIDENCE
        report["low_confidence_traffic"] = int(low.sum())
        out.loc[low, ["congestion", "current_speed", "free_flow_speed"]] = np.nan

    # Kapalı yollar trafik analizine girmez (tıkanıklık değil, kesinti)
    if "road_closed" in out.columns:
        closed = out["road_closed"] == True  # noqa: E712
        report["road_closed"] = int(closed.sum())
        out.loc[closed, "congestion"] = np.nan

    # Negatif konsantrasyon fiziksel olarak imkânsız
    for p in POLLUTANTS:
        if p in out.columns:
            bad = out[p] < 0
            if bad.any():
                report[f"{p}_negative"] = int(bad.sum())
                out.loc[bad, p] = np.nan

    # IQR ile aykırı değer işaretleme (il bazında, çünkü taban seviyeler farklı)
    outliers = {}
    for p in POLLUTANTS:
        if p not in out.columns:
            continue
        def flag(g):
            q1, q3 = g.quantile(0.25), g.quantile(0.75)
            iqr = q3 - q1
            return (g < q1 - 3 * iqr) | (g > q3 + 3 * iqr)
        mask = out.groupby("plate")[p].transform(flag).fillna(False)
        outliers[p] = int(mask.sum())
        out.loc[mask, p] = np.nan
    report["outliers_iqr"] = outliers

    report["output_rows"] = len(out)
    log.info("Temizleme raporu: %s", report)
    return out, report


# ---------------------------------------------------------------------------
# 3. Tanımlayıcı istatistik (Hedef 3)
# ---------------------------------------------------------------------------
def descriptive(df: pd.DataFrame) -> pd.DataFrame:
    cols = [c for c in POLLUTANTS + ["congestion"] if c in df.columns]
    return (
        df.groupby("name")[cols]
        .agg(["mean", "median", "max", "min", "std", "count"])
        .round(3)
    )


# ---------------------------------------------------------------------------
# 4. Kısmi korelasyon — projenin bilimsel çekirdeği
# ---------------------------------------------------------------------------
def partial_correlation(df: pd.DataFrame, x: str, y: str, controls: list[str]) -> dict:
    """x ile y arasındaki, `controls` etkisinden arındırılmış korelasyon.

    Yöntem: x ve y'yi ayrı ayrı kontrol değişkenlerine regresyonla uydur,
    artıkları (residual) al, artıklar arasındaki Pearson korelasyonunu hesapla.
    Bu, kontrol değişkenlerinin doğrusal etkisini her iki taraftan da siler.
    """
    use = [x, y] + [c for c in controls if c in df.columns]
    sub = df[use].dropna()
    if len(sub) < 30:
        return {"n": len(sub), "error": "yetersiz veri (en az 30 gözlem gerekir)"}

    raw = sub[x].corr(sub[y])

    ctrl = [c for c in controls if c in sub.columns]
    if not ctrl:
        return {"n": len(sub), "raw_r": round(raw, 4), "partial_r": None}

    C = np.column_stack([np.ones(len(sub))] + [sub[c].values for c in ctrl])

    def residual(series):
        beta, *_ = np.linalg.lstsq(C, series.values, rcond=None)
        return series.values - C @ beta

    rx, ry = residual(sub[x]), residual(sub[y])
    partial = float(np.corrcoef(rx, ry)[0, 1])

    return {
        "n": len(sub),
        "raw_r": round(float(raw), 4),
        "partial_r": round(partial, 4),
        "controls": ctrl,
        # Ham ve kısmi korelasyon arasındaki fark, meteorolojinin ne kadar
        # sahte ilişki ürettiğini gösterir. Raporda bu farkı tartışın.
        "confounding_effect": round(float(raw) - partial, 4),
    }


def lagged_correlation(df: pd.DataFrame, x: str, y: str, max_lag: int = 6) -> dict:
    """Trafiğin kirliliğe etkisi anında değil, gecikmeli ortaya çıkar.

    Emisyon birikir ve dağılır; en güçlü korelasyonun kaç saat gecikmede
    olduğunu bulmak, nedensellik iddianızı güçlendirir.
    """
    out = {}
    for lag in range(0, max_lag + 1):
        vals = []
        for _, g in df.groupby("plate"):
            if x not in g or y not in g:
                continue
            # Saatlik ızgaraya otur: kayıp saat varsa kaydırma satır değil saat saysın
            g = g.set_index("ts").sort_index()[[x, y]]
            g = g[~g.index.duplicated()].asfreq("h")
            shifted = g[x].shift(lag)
            pair = pd.concat([shifted, g[y]], axis=1).dropna()
            if len(pair) >= 20:
                r = pair.iloc[:, 0].corr(pair.iloc[:, 1])
                # Trafiği hep 0 olan (gece boş) bir ilde r tanımsızdır; ortalamayı bozmasın
                if np.isfinite(r):
                    vals.append(r)
        if vals:
            out[f"lag_{lag}h"] = round(float(np.mean(vals)), 4)
            out[f"lag_{lag}h_il"] = len(vals)
    return out


# ---------------------------------------------------------------------------
# 5. Giriş noktası
# ---------------------------------------------------------------------------
def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=1)
    ap.add_argument("--figures", action="store_true", help="Matplotlib/Seaborn figürlerini üret")
    ap.add_argument("--csv", type=str, help="Firestore yerine yerel CSV'den oku (test için)")
    ap.add_argument("--olcum", type=str, metavar="KLASÖR",
                    help="Kirleticiyi modelden değil, Bakanlık Excel'lerinden al (ör. ../data/bakanlik). "
                         "Sonuç Firestore'a değil analysis/output/olcum_analizi.json'a yazılır.")
    ap.add_argument("--ibb", action="store_true",
                    help="İstanbul'un resmî ölçümlerini İBB açık verisinden al (--olcum ile birlikte de olur).")
    args = ap.parse_args()
    measured = bool(args.olcum or args.ibb)

    end = datetime.now(timezone.utc)
    start = end - timedelta(days=args.days)

    if args.csv:
        df = to_hourly(pd.read_csv(args.csv, parse_dates=["ts"]))
    else:
        from firestore_client import read_snapshots, write_daily_stats

        snaps = read_snapshots(
            start.strftime("%Y-%m-%dT%H:%M:%SZ"), end.strftime("%Y-%m-%dT%H:%M:%SZ")
        )
        log.info("%s snapshot okundu", len(snaps))
        raw = snapshots_to_frame(snaps)
        df = to_hourly(drop_old_points(raw) if not raw.empty else raw)

    if df.empty:
        log.warning("Analiz edilecek veri yok.")
        return 0

    if measured:
        from bakanlik import ibb_gecmis, il_saatlik, oku_klasor
        parts = ([oku_klasor(args.olcum)] if args.olcum else []) + ([ibb_gecmis(start, end)] if args.ibb else [])
        olcum = pd.concat(parts, ignore_index=True)
        if olcum.empty:
            log.warning("Ölçüm alınamadı.")
            return 1
        # Aynı istasyon iki kaynakta da varsa bir kez sayılır
        olcum = olcum.drop_duplicates(["plate", "station", "ts"], keep="first")
        df = use_measurements(df, il_saatlik(olcum))
        log.info("Ölçümle eşleşen: %d il-saat, %d il", len(df), df["plate"].nunique())
        if df.empty:
            log.warning("Ölçümlerle trafik aynı saatlere denk gelmiyor; --days değerini artırın.")
            return 0

    df, cleaning_report = clean(df)

    stats = {
        "date": end.strftime("%Y-%m-%d"),
        "window_days": args.days,
        # Kirletici nereden: rapora yalnızca "ölçüm" sonuçları girer (karar 1, 18)
        "pollutant_source": "olcum" if measured else "model_open_meteo",
        "cleaning": cleaning_report,
        "descriptive": descriptive(df).to_json(),
        "correlations": {},
        "lagged": {},
    }

    for p in POLLUTANTS:
        if p in df.columns and "congestion" in df.columns:
            stats["correlations"][p] = partial_correlation(df, "congestion", p, CONTROLS)
            stats["lagged"][p] = lagged_correlation(df, "congestion", p)

    for p, res in stats["correlations"].items():
        if "partial_r" in res and res["partial_r"] is not None:
            log.info(
                "%-18s ham r=%+.3f  kısmi r=%+.3f  (meteoroloji etkisi %+.3f, n=%d)",
                p, res["raw_r"], res["partial_r"], res["confounding_effect"], res["n"],
            )

    if args.figures:
        from figures import make_all
        make_all(df, stats)

    if measured:
        out = Path(__file__).resolve().parent / "output" / "olcum_analizi.json"
        out.parent.mkdir(exist_ok=True)
        out.write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")
        log.info("Sonuç: %s", out)
    elif not args.csv:
        write_daily_stats(stats["date"], stats)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
