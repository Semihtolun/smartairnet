"""EEA'dan Türkiye'nin resmî, doğrulanmış (E1a) saatlik hava kalitesi ölçümlerini içe aktarır.

Kaynak: European Environment Agency, Air Quality Download Service.
Türkiye EEA üyesidir; bu veriler Çevre, Şehircilik ve İklim Değişikliği
Bakanlığı'nın ulusal izleme ağı (UHKİA) ölçümleridir, ülke tarafından
doğrulanıp EEA'ya raporlanmıştır. Anahtar gerektirmez.

Sınır: Türkiye EEA'ya güncel (E2a) veri göndermiyor; doğrulanmış veri
yıllık geliyor (Kasım 2026 itibarıyla 2025 sonuna kadar). Bu veri geçmiş
analiz içindir, canlı harita için değil.

GitHub Actions'ta çalışır (.github/workflows/eea-import.yml). Çıktılar:
  data/eea/istasyonlar.csv              istasyon listesi + il eşleştirmesi   (depoya girer)
  data/eea/il_saatlik.parquet           il × saat medyanı, 5 kirletici       (depoya girer)
  data/eea/ozet.md                      kapsam ve kontrol raporu             (depoya girer)
  data/eea/raw/istasyon_<kirletici>.parquet  istasyon × saat ham veri  (depoya GİRMEZ, Actions artifact)

Kullanım:
  PYTHONPATH=collector python tools/eea_import.py --start 2024-01-01 --end 2025-12-31
"""

import argparse
import io
import logging
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import pandas as pd
import pyarrow.parquet as pq
import requests

from config import PROVINCES  # collector/config.py
from sources.openaq import _haversine_km, _norm  # aynı il eşleştirme kuralları

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)-7s %(message)s")
log = logging.getLogger("eea")

API = "https://eeadmz1-downloads-api-appservice.azurewebsites.net"
OUT = Path("data/eea")
RAW = OUT / "raw"

# API'de kullanılan ad → projenin iç adı
POLLUTANTS = {
    "PM10": "pm10",
    "NO2": "nitrogen_dioxide",
    "SO2": "sulphur_dioxide",
    "O3": "ozone",
    "PM2.5": "pm2_5",
}

# EEA geçerlilik kodları: 1, 2, 3 geçerli; 0, -1, -99 geçersiz.
VALID_CODES = {1, 2, 3}

report: list[str] = []


def say(s: str = "") -> None:
    log.info(s) if s else None
    report.append(s)


# ---------------------------------------------------------------------------
# İstasyon metadatası
# ---------------------------------------------------------------------------
def _col(df: pd.DataFrame, *keys: str) -> str | None:
    """Sütun adlarını boşluk/büyük harf farkından bağımsız bulur."""
    norm = {c.lower().replace(" ", "").replace("_", ""): c for c in df.columns}
    for k in keys:
        if k in norm:
            return norm[k]
    for k in keys:
        for nk, c in norm.items():
            if k in nk:
                return c
    return None


# İstasyon metadatası için iki EEA adresi; ilki hata verirse ikincisi denenir.
METADATA_URLS = [
    "https://discomap.eea.europa.eu/App/AQViewer/download?fqn=Airquality_Dissem.b2g.measurements&f=csv",
    "https://discomap.eea.europa.eu/map/fme/metadata/PanEuropean_metadata.csv",
]


def load_metadata() -> pd.DataFrame:
    """EEA istasyon metadatasını indirir, Türkiye satırlarını döndürür."""
    raw, used = None, None
    for url in METADATA_URLS:
        for attempt in range(1, 5):
            try:
                r = requests.get(url, timeout=300)
                r.raise_for_status()
                if len(r.content) < 10_000:
                    raise ValueError(f"çok küçük yanıt ({len(r.content)} bayt)")
                raw, used = r.content, url
                break
            except Exception as exc:  # noqa: BLE001
                say(f"- Metadata denemesi {attempt}/4 başarısız ({url.split('/')[-1][:40]}): `{exc}`")
                time.sleep(30 * attempt)
        if raw:
            break
    if not raw:
        say("- **Metadata hiçbir adresten indirilemedi.** Ölçümler illere bağlanamadı; "
            "ham veri yine de artifact olarak saklandı. Workflow'u daha sonra yeniden çalıştırın.")
        return pd.DataFrame()
    say(f"- Metadata kaynağı: `{used}` ({len(raw) / 1e6:.1f} MB)")

    sep = "\t" if raw[:2000].count(b"\t") > raw[:2000].count(b",") else ","
    df = pd.read_csv(io.BytesIO(raw), sep=sep, low_memory=False)

    cc = _col(df, "countrycode", "country")
    if cc:
        df = df[df[cc].astype(str).str.upper().isin(["TR", "TÜRKIYE", "TURKEY", "TÜRKİYE"])]
    say(f"- Metadata sütunları: `{list(df.columns)}`")
    say(f"- Türkiye satırı: {len(df)}")
    return df


def build_station_table(meta: pd.DataFrame) -> pd.DataFrame:
    """Örnekleme noktası → istasyon, konum, tip, il."""
    sp = _col(meta, "samplingpoint", "samplingpointid")
    lat = _col(meta, "latitude")
    lon = _col(meta, "longitude")
    name = _col(meta, "airqualitystationname", "stationname")
    code = _col(meta, "airqualitystationeoicode", "eoicode", "airqualitystation")
    stype = _col(meta, "airqualitystationtype", "stationtype")
    area = _col(meta, "airqualitystationarea", "stationarea")
    tz = _col(meta, "timezone")
    if not (sp and lat and lon):
        say(f"- **Gerekli sütunlar bulunamadı** (samplingpoint={sp}, lat={lat}, lon={lon})")
        return pd.DataFrame()

    t = pd.DataFrame({
        "sampling_point": meta[sp].astype(str).str.split("/").str[-1],
        "station_code": meta[code].astype(str) if code else None,
        "station_name": meta[name].astype(str) if name else None,
        "station_type": meta[stype].astype(str) if stype else None,
        "station_area": meta[area].astype(str) if area else None,
        "lat": pd.to_numeric(meta[lat], errors="coerce"),
        "lon": pd.to_numeric(meta[lon], errors="coerce"),
        "timezone": meta[tz].astype(str) if tz else None,
    }).dropna(subset=["lat", "lon"]).drop_duplicates("sampling_point")

    by_name = {_norm(p["name"]): p for p in PROVINCES}

    def assign(row):
        # 1) İstasyon adı bir il adıyla başlıyorsa: "Ankara (Kayas)", "Izmir-Gaziemir"
        if row.station_name and row.station_name != "None":
            first = _norm(str(row.station_name)).replace("(", " ").replace("-", " ").split()
            if first and first[0] in by_name:
                p = by_name[first[0]]
                return p["plate"], p["name"], "station_name"
        # 2) En yakın il merkezi (il sınırına yakın istasyonlarda hata payı var)
        p = min(PROVINCES, key=lambda q: _haversine_km(row.lat, row.lon, q["lat"], q["lon"]))
        return p["plate"], p["name"], "nearest_center"

    t[["plate", "province", "province_method"]] = t.apply(lambda r: pd.Series(assign(r)), axis=1)
    return t


# ---------------------------------------------------------------------------
# Ölçümler
# ---------------------------------------------------------------------------
def list_urls(pollutant: str, start: str, end: str) -> list[str]:
    body = {
        "countries": ["TR"], "cities": [], "pollutants": [pollutant],
        "dataset": 2, "source": "API",
        "dateTimeStart": f"{start}T00:00:00Z", "dateTimeEnd": f"{end}T23:59:59Z",
        "aggregationType": "hour", "email": "",
    }
    for attempt in range(3):
        r = requests.post(f"{API}/ParquetFile/urls", json=body, timeout=180)
        if r.ok:
            return [l.strip().strip('"') for l in r.text.splitlines() if l.strip().lower().startswith("http")]
        log.warning("URL listesi HTTP %s (%s/3)", r.status_code, attempt + 1)
        time.sleep(10)
    return []


def fetch_one(url: str, start: pd.Timestamp, end: pd.Timestamp) -> pd.DataFrame | None:
    for attempt in range(3):
        try:
            r = requests.get(url, timeout=180)
            r.raise_for_status()
            tbl = pq.read_table(io.BytesIO(r.content), columns=["Samplingpoint", "Start", "Value", "Unit", "Validity"])
            df = tbl.to_pandas()
            df["Start"] = pd.to_datetime(df["Start"], errors="coerce")
            df = df[(df["Start"] >= start) & (df["Start"] <= end)]
            df = df[df["Validity"].isin(VALID_CODES)]
            if df.empty:
                return None
            df["Value"] = pd.to_numeric(df["Value"].astype(str), errors="coerce").astype("float32")
            df["sampling_point"] = df["Samplingpoint"].astype(str).str.split("/").str[-1]
            return df[["sampling_point", "Start", "Value", "Unit"]]
        except Exception as exc:  # noqa: BLE001
            log.warning("İndirme hatası (%s/3) %s: %s", attempt + 1, url.rsplit("/", 1)[-1], exc)
            time.sleep(5)
    return None


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", default="2024-01-01")
    ap.add_argument("--end", default="2025-12-31")
    ap.add_argument("--workers", type=int, default=8)
    args = ap.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    RAW.mkdir(parents=True, exist_ok=True)
    start, end = pd.Timestamp(args.start), pd.Timestamp(args.end) + pd.Timedelta(hours=23)

    say("# EEA içe aktarma özeti")
    say("")
    say(f"Kaynak: European Environment Agency, Air Quality Download Service, dataset 2 (E1a, doğrulanmış). "
        f"Veri sahibi: T.C. Çevre, Şehircilik ve İklim Değişikliği Bakanlığı.")
    say(f"Dönem: {args.start} – {args.end}")
    say("")
    say("## İstasyon metadatası")
    meta = load_metadata()
    stations = build_station_table(meta) if not meta.empty else pd.DataFrame()
    if not stations.empty:
        tzs = stations["timezone"].dropna().value_counts().head(3).to_dict()
        say(f"- Eşlenen örnekleme noktası: {len(stations)}; metadata saat dilimi: `{tzs}`")
        say(f"- İl eşleştirme yöntemi: `{stations['province_method'].value_counts().to_dict()}`")

    il_frames = []
    say("")
    say("## Kirleticiler")
    for api_name, internal in POLLUTANTS.items():
        urls = list_urls(api_name, args.start, args.end)
        say(f"\n### {api_name}")
        say(f"- Dosya (örnekleme noktası): {len(urls)}")
        if not urls:
            continue

        parts = []
        with ThreadPoolExecutor(max_workers=args.workers) as pool:
            futs = [pool.submit(fetch_one, u, start, end) for u in urls]
            for i, f in enumerate(as_completed(futs), 1):
                d = f.result()
                if d is not None:
                    parts.append(d)
                if i % 100 == 0:
                    log.info("%s: %s/%s dosya", api_name, i, len(urls))
        if not parts:
            say("- Bu dönemde geçerli ölçüm yok")
            continue

        df = pd.concat(parts, ignore_index=True)
        units = df["Unit"].value_counts().to_dict()
        say(f"- Geçerli saatlik ölçüm: {len(df):,} · birim: `{units}`")
        df = df[df["Unit"].astype(str).str.lower().str.startswith("ug")]  # yalnız µg/m³

        df.rename(columns={"Start": "time", "Value": internal}).drop(columns="Unit").to_parquet(
            RAW / f"istasyon_{internal}.parquet", index=False, compression="zstd")

        if stations.empty:
            continue
        merged = df.merge(stations[["sampling_point", "plate"]], on="sampling_point", how="left")
        unmatched = merged["plate"].isna().mean()
        say(f"- Metadatada bulunamayan ölçüm oranı: %{unmatched * 100:.1f}")
        merged = merged.dropna(subset=["plate"])

        g = merged.groupby(["plate", "Start"])["Value"]
        il = pd.DataFrame({internal: g.median().astype("float32"),
                           f"{internal}_n": g.size().astype("int16")}).reset_index()
        il_frames.append(il.rename(columns={"Start": "time"}))
        say(f"- Veri olan il: {il['plate'].nunique()}/81")

        # Saat dilimi kontrolü: NO2 trafik nedeniyle sabah 07–09 ve akşam 18–21
        # civarında tepe yapar. Tepe 04–06'da görünüyorsa zamanlar UTC'dir.
        if internal == "nitrogen_dioxide":
            prof = merged.groupby(merged["Start"].dt.hour)["Value"].median().round(1)
            say(f"- NO₂ saatlik medyan profili (saat → µg/m³): `{prof.to_dict()}`")
            say(f"- En yüksek iki saat: {prof.nlargest(2).index.tolist()} "
                f"(yerel saatte 7–9 ve 18–21 beklenir; 4–6 ve 15–18 çıkarsa zamanlar UTC'dir)")

    if not stations.empty:
        stations.to_csv(OUT / "istasyonlar.csv", index=False)

    if il_frames:
        out = il_frames[0]
        for f in il_frames[1:]:
            out = out.merge(f, on=["plate", "time"], how="outer")
        out = out.sort_values(["plate", "time"])
        out.to_parquet(OUT / "il_saatlik.parquet", index=False, compression="zstd")
        size = (OUT / "il_saatlik.parquet").stat().st_size / 1e6
        say("")
        say("## İl tablosu")
        say(f"- Satır: {len(out):,}, il: {out['plate'].nunique()}, dosya: {size:.1f} MB")
        cov = out.groupby("plate")["pm10"].count() if "pm10" in out else pd.Series(dtype=int)
        names = {p["plate"]: p["name"] for p in PROVINCES}
        missing = [names[p] for p in names if p not in cov.index or cov.get(p, 0) == 0]
        say(f"- PM10 verisi olmayan iller: {', '.join(missing) if missing else 'yok'}")

    (OUT / "ozet.md").write_text("\n".join(report) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
