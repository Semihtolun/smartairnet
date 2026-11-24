"""Hava kalitesi kaynak testi — GitHub Actions'ta çalışır, sonucu Markdown yazar.

Soru: Türkiye'nin resmî istasyon ölçümleri, Avrupa Çevre Ajansı (EEA) üzerinden
güncel (saatlik, E2a) ve geçmiş (doğrulanmış, E1a) olarak alınabiliyor mu?

Türkiye EEA üyesidir ve Bakanlık ölçümlerini EEA'ya raporlar. Bu betik
EEA Air Quality Download Service API'sini sorgular ve:
  - kaç ölçüm noktası döndüğünü,
  - örnek dosyalardaki EN SON ölçüm saatini (veri ne kadar taze?)
yazar. Anahtar gerektirmez.
"""

import io
import sys
import traceback
from datetime import datetime, timedelta, timezone

import pandas as pd
import requests

API = "https://eeadmz1-downloads-api-appservice.azurewebsites.net"
OUT = sys.argv[1] if len(sys.argv) > 1 else "kaynak-testi.md"
now = datetime.now(timezone.utc)
lines = [f"# Hava kalitesi kaynak testi\n", f"Çalışma zamanı (UTC): {now:%Y-%m-%d %H:%M}\n"]


def log(s=""):
    print(s)
    lines.append(s)


def urls_for(dataset: int, pollutant: str, days: int):
    body = {
        "countries": ["TR"],
        "cities": [],
        "pollutants": [pollutant],
        "dataset": dataset,
        "source": "API",
        "dateTimeStart": (now - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "dateTimeEnd": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "aggregationType": "hour",
        "email": "",
    }
    r = requests.post(f"{API}/ParquetFile/urls", json=body, timeout=120)
    log(f"- HTTP {r.status_code}")
    if not r.ok:
        log(f"- Yanıt: `{r.text[:300]}`")
        return []
    text = r.text.strip().splitlines()
    urls = [l.strip().strip('"') for l in text if l.strip().lower().startswith("http")]
    return urls


def latest_in(url: str):
    r = requests.get(url, timeout=120)
    r.raise_for_status()
    df = pd.read_parquet(io.BytesIO(r.content))
    cols = list(df.columns)
    start_col = next((c for c in cols if c.lower() in ("start", "datetimebegin")), None)
    val_col = next((c for c in cols if c.lower() in ("value", "concentration")), None)
    last = pd.to_datetime(df[start_col], utc=True, errors="coerce").max() if start_col else None
    sample = df.tail(3).to_string(index=False)[:600]
    return cols, last, len(df), sample, (df[val_col].tail(1).tolist() if val_col else None)


try:
    r = requests.get(f"{API}/Country", timeout=60)
    log("\n## Ülke listesi")
    log(f"- HTTP {r.status_code}; 'TR' listede: {'TR' in r.text}")
except Exception as exc:  # noqa: BLE001
    log(f"- HATA: {exc}")

for dataset, name, days in [(1, "E2a — güncel, saatlik (doğrulanmamış)", 7),
                            (2, "E1a — doğrulanmış geçmiş", 800)]:
    log(f"\n## Dataset {dataset}: {name}, PM10, son {days} gün")
    try:
        urls = urls_for(dataset, "PM10", days)
        log(f"- Ölçüm noktası (dosya) sayısı: **{len(urls)}**")
        for u in urls[:3]:
            try:
                cols, last, n, sample, lastval = latest_in(u)
                age = (now - last).total_seconds() / 3600 if last is not None and pd.notna(last) else None
                log(f"\n- `{u.rsplit('/', 1)[-1]}`")
                log(f"  - Satır: {n}, sütunlar: {cols}")
                log(f"  - En son ölçüm: **{last}** ({age:.1f} saat önce)" if age is not None else f"  - En son ölçüm: {last}")
                log(f"  - Son değer: {lastval}")
                log("  ```\n" + sample + "\n  ```")
            except Exception as exc:  # noqa: BLE001
                log(f"  - Dosya okunamadı: {exc}")
    except Exception:  # noqa: BLE001
        log("```\n" + traceback.format_exc()[-1500:] + "\n```")

with open(OUT, "w", encoding="utf-8") as f:
    f.write("\n".join(lines) + "\n")
print(f"\nYazıldı: {OUT}")
