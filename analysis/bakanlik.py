"""Bakanlığın sitesinden elle indirilen resmî saatlik ölçümleri okur.

Kaynak: T.C. Çevre, Şehircilik ve İklim Değişikliği Bakanlığı, UHKİA
https://sim.csb.gov.tr/STN/STN_Report/StationDataDownloadNew
(Saatlik → Sorgula → "Detaylı Ölçüm Değerleri" → Excel). Sayfa bir seferde
bir istasyon verir; her dosya olduğu gibi data/bakanlik/ klasörüne konur.

Klasör depoya GİRMEZ (.gitignore): depo herkese açık, ham resmî veriyi
izinsiz yeniden dağıtmayız. Ekip dosyaları kendi arasında paylaşır.

Dosya biçimi:
    satır 1:  Tarih | "İstanbul - Aksaray" (birleşik hücre)
    satır 2:        | PM10 ( µg/m3 ) | PM 2.5 ( µg/m3 ) | ...
    sonrası:  tarih | "30,20" (virgüllü metin) | ...

Saat anlamı (VARSAYIM): "12:00" satırı 11:00–12:00 ortalaması sayılır. 12:46'da
indirilen dosyada 12:00 satırı doluydu; 12:00–13:00 ortalaması o an bitmiş
olamazdı. Bakanlık aksini bildirirse SAAT_KAYMASI değiştirilmeli; yanlışsa
gecikme sonuçları 1 saat kayar.
"""

import logging
import re
from datetime import datetime, timedelta
from pathlib import Path

import pandas as pd
from openpyxl import load_workbook

from config import PROVINCES  # collector/config.py

log = logging.getLogger("bakanlik")

SAAT_KAYMASI = timedelta(hours=1)

KIRLETICI = {
    "PM10": "pm10",
    "PM2.5": "pm2_5",
    "SO2": "sulphur_dioxide",
    "NO2": "nitrogen_dioxide",
    "O3": "ozone",
    "CO": "carbon_monoxide",
}
TARIH_BICIMLERI = ("%d.%m.%Y %H:%M", "%d.%m.%Y %H:%M:%S")


def _norm(s: str) -> str:
    return s.replace("İ", "i").replace("I", "ı").lower().strip()


ILLER = {_norm(p["name"]): p for p in PROVINCES}


def _sayi(v) -> float | None:
    if v is None or isinstance(v, (int, float)):
        return v
    s = str(v).strip()
    if "," in s:  # Türkçe yazım: 1.234,50
        s = s.replace(".", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None  # boş, "-" vb.


def _tarih(v) -> datetime | None:
    if isinstance(v, datetime):
        return v
    for bicim in TARIH_BICIMLERI:
        try:
            return datetime.strptime(str(v).strip(), bicim)
        except ValueError:
            pass
    return None


def oku(path: Path) -> pd.DataFrame:
    """Tek dosya → saat × istasyon tablosu (ts: ölçülen saatin başı, UTC)."""
    rows = list(load_workbook(path, data_only=True).active.iter_rows(values_only=True))
    if len(rows) < 3 or str(rows[0][0]).strip() != "Tarih":
        raise ValueError("beklenen başlık yok; 'Detaylı Ölçüm Değerleri' Excel'i mi?")

    # Sütun → (il, istasyon, kirletici). İstasyon adı birleşik hücrede: sağa taşınır.
    sutun: dict[int, tuple[dict, str, str]] = {}
    baslik = None
    for i in range(1, len(rows[1])):
        baslik = (rows[0][i] if i < len(rows[0]) else None) or baslik
        etiket = str(rows[1][i] or "")
        ad = re.sub(r"\s+", "", etiket.split("(")[0])
        if not baslik or ad not in KIRLETICI:
            if etiket:
                log.warning("%s: '%s' sütunu tanınmadı, atlandı", path.name, etiket)
            continue
        birim = etiket[len(etiket.split("(")[0]):]
        if not re.search(r"[µμ]g", birim):
            raise ValueError(f"{ad} birimi µg/m³ değil: {etiket}")
        il, _, istasyon = str(baslik).partition(" - ")
        if _norm(il) not in ILLER:
            raise ValueError(f"il adı tanınmadı: {baslik}")
        sutun[i] = (ILLER[_norm(il)], istasyon.strip(), KIRLETICI[ad])
    if not sutun:
        raise ValueError("kirletici sütunu bulunamadı")

    out, atlanan = [], 0
    for row in rows[2:]:
        t = _tarih(row[0])
        if t is None:
            atlanan += row[0] is not None
            continue
        ts = pd.Timestamp(t).round("min").tz_localize("Europe/Istanbul").tz_convert("UTC") - SAAT_KAYMASI
        by_st: dict[tuple, dict] = {}
        for i, (p, istasyon, k) in sutun.items():
            d = by_st.setdefault((p["plate"], istasyon),
                                 {"ts": ts, "plate": p["plate"], "name": p["name"], "station": istasyon})
            d[k] = _sayi(row[i]) if i < len(row) else None
        out += by_st.values()
    if atlanan:
        log.warning("%s: tarihi okunamayan %d satır atlandı", path.name, atlanan)
    return pd.DataFrame(out)


def oku_klasor(folder: str | Path) -> pd.DataFrame:
    """Klasördeki bütün dosyalar, tekrar eden saatler tekilleştirilmiş."""
    files = [f for f in sorted(Path(folder).glob("*.xlsx")) if not f.name.startswith("~$")]
    frames = []
    for f in files:
        try:
            frames.append(oku(f))
        except Exception as err:
            log.error("%s OKUNAMADI: %s", f.name, err)
    if not frames:
        raise SystemExit(f"{folder} içinde okunabilir .xlsx yok.")
    # Üst üste binen dönemlerde (aynı istasyon iki kez indirilmiş) son dosya geçerli
    df = pd.concat(frames, ignore_index=True).drop_duplicates(["plate", "station", "ts"], keep="last")
    for (il, ist), g in df.groupby(["name", "station"]):
        log.info("%s - %s: %d saat, %s – %s", il, ist, len(g), g.ts.min(), g.ts.max())
    return df


def ibb_gecmis(start: datetime, end: datetime) -> pd.DataFrame:
    """İstanbul'un İBB açık verisinden saatlik ölçümleri; `oku` ile aynı biçim."""
    from sources import ibb  # collector/sources/ibb.py

    rows = []
    for s in ibb.stations():
        for ts, vals in ibb.hourly(s["id"], start, end):
            rows.append({"ts": pd.Timestamp(ts).tz_convert("UTC") - SAAT_KAYMASI,
                         "plate": ibb.PLATE, "name": ibb.PROVINCE, "station": s["name"], **vals})
    df = pd.DataFrame(rows)
    if not df.empty:
        log.info("İBB: %d istasyon, %d istasyon-saat", df["station"].nunique(), len(df))
    return df


def il_saatlik(df: pd.DataFrame) -> pd.DataFrame:
    """İl × saat: istasyonların medyanı (CLAUDE.md, karar 3)."""
    cols = [c for c in KIRLETICI.values() if c in df.columns]
    g = df.groupby(["plate", "ts"])
    out = g[cols].median()
    out["station_count"] = g["station"].nunique()
    return out.reset_index()
