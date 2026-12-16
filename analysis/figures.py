"""Matplotlib + Seaborn figürleri — makale ve sonuç raporu için.

Bu figürler siteye GİTMEZ. Sitedeki grafikler Recharts ile tarayıcıda çizilir
(etkileşimli olmaları gerekir). Buradakiler 300 DPI baskı kalitesinde,
hakemli dergiye gönderilecek dosyalardır. İkisini karıştırmayın.
"""

import logging
from pathlib import Path

import matplotlib
matplotlib.use("Agg")           # başsız ortam (GitHub Actions) için zorunlu
import matplotlib.pyplot as plt
import pandas as pd
import seaborn as sns

log = logging.getLogger("figures")

OUT = Path(__file__).resolve().parent / "output"
OUT.mkdir(exist_ok=True)

sns.set_theme(style="whitegrid", context="paper", font_scale=1.1)
DPI = 300


def _save(fig, name: str):
    path = OUT / f"{name}.png"
    fig.savefig(path, dpi=DPI, bbox_inches="tight")
    plt.close(fig)
    log.info("Figür kaydedildi: %s", path)


def fig_daily_profile(df: pd.DataFrame, pollutant: str = "pm10"):
    """Saatlik profil: trafik ve kirlilik aynı eksende.

    Rush hour tepeleri burada görünür. İki serinin tepe saatleri arasındaki
    kayma, gecikmeli korelasyon bulgusunun görsel kanıtıdır.
    """
    if "congestion" not in df or pollutant not in df:
        return
    d = df.copy()
    d["hour"] = d["ts"].dt.tz_convert("Europe/Istanbul").dt.hour

    fig, ax1 = plt.subplots(figsize=(9, 4.5))
    hourly = d.groupby("hour")[["congestion", pollutant]].mean()

    ax1.plot(hourly.index, hourly["congestion"], marker="o", lw=2, label="Tıkanıklık indeksi")
    ax1.set_xlabel("Saat (TRT)")
    ax1.set_ylabel("Tıkanıklık indeksi (0–1)")
    ax1.set_xticks(range(0, 24, 2))

    ax2 = ax1.twinx()
    ax2.plot(hourly.index, hourly[pollutant], marker="s", lw=2, ls="--",
             color="tab:red", label=f"{pollutant.upper()}")
    ax2.set_ylabel(f"{pollutant.upper()} (µg/m³)")
    ax2.grid(False)

    lines = ax1.get_lines() + ax2.get_lines()
    ax1.legend(lines, [l.get_label() for l in lines], loc="upper left")
    ax1.set_title(f"Günlük profil: trafik yoğunluğu ve {pollutant.upper()}")
    _save(fig, f"gunluk_profil_{pollutant}")


def fig_correlation_matrix(df: pd.DataFrame):
    """Değişkenler arası korelasyon matrisi — meteoroloji dahil.

    Meteoroloji değişkenlerini matrise DAHİL EDİN. Rüzgârın kirlilikle
    korelasyonunun trafikten güçlü çıktığını göstermek, kısmi korelasyon
    kullanma gerekçenizin görsel kanıtıdır.
    """
    cols = [c for c in [
        "congestion", "pm10", "pm2_5", "nitrogen_dioxide",
        "wind_speed_10m", "temperature_2m", "boundary_layer_height",
    ] if c in df.columns]
    if len(cols) < 3:
        return
    corr = df[cols].corr()

    fig, ax = plt.subplots(figsize=(7.5, 6))
    sns.heatmap(corr, annot=True, fmt=".2f", cmap="RdBu_r", center=0,
                vmin=-1, vmax=1, square=True, linewidths=0.5, ax=ax,
                cbar_kws={"label": "Pearson r"})
    ax.set_title("Değişkenler arası korelasyon matrisi")
    _save(fig, "korelasyon_matrisi")


def fig_province_ranking(df: pd.DataFrame, pollutant: str = "pm10", top: int = 20):
    if pollutant not in df or "name" not in df:
        return
    means = df.groupby("name")[pollutant].mean().dropna().sort_values(ascending=False).head(top)

    fig, ax = plt.subplots(figsize=(8, max(4, len(means) * 0.3)))
    sns.barplot(x=means.values, y=means.index, ax=ax, color="tab:blue")
    ax.set_xlabel(f"Ortalama {pollutant.upper()} (µg/m³)")
    ax.set_ylabel("")
    ax.set_title(f"En yüksek {pollutant.upper()} ortalamasına sahip {top} il")
    _save(fig, f"il_siralamasi_{pollutant}")


def fig_lag_curve(stats: dict, pollutant: str = "pm10"):
    """Gecikmeli korelasyon eğrisi — tepe noktası nedensellik argümanıdır."""
    # "lag_3h_il" anahtarları korelasyon değil, kaç ilden hesaplandığıdır
    lagged = {k: v for k, v in ((stats.get("lagged") or {}).get(pollutant) or {}).items() if k.endswith("h")}
    if not lagged:
        return
    lags = [int(k.split("_")[1].rstrip("h")) for k in lagged]
    vals = list(lagged.values())

    fig, ax = plt.subplots(figsize=(7, 4))
    ax.plot(lags, vals, marker="o", lw=2)
    ax.axhline(0, color="gray", lw=0.8)
    peak = lags[vals.index(max(vals, key=abs))]
    ax.axvline(peak, color="tab:red", ls=":", label=f"En güçlü ilişki: {peak} saat gecikme")
    ax.set_xlabel("Trafik gecikmesi (saat)")
    ax.set_ylabel("Korelasyon katsayısı")
    ax.set_title(f"Trafik → {pollutant.upper()} gecikmeli korelasyonu")
    ax.legend()
    _save(fig, f"gecikme_egrisi_{pollutant}")


def fig_data_coverage(df: pd.DataFrame):
    """Veri kapsama haritası — raporda ZORUNLU.

    İstasyon dağılımı dengesizdir: İstanbul'da onlarca istasyon varken bazı
    illerde bir tane bile yoktur. Bu figürü rapora koyup temsil sınırlamasını
    kendiniz belirtin; hakem sormadan önce.
    """
    if "name" not in df:
        return
    cols = [c for c in ["congestion", "pm10", "wind_speed_10m"] if c in df.columns]
    if not cols:
        return
    cov = df.groupby("name")[cols].apply(lambda g: g.notna().mean()) * 100

    fig, ax = plt.subplots(figsize=(7, max(5, len(cov) * 0.18)))
    sns.heatmap(cov, cmap="YlGnBu", vmin=0, vmax=100, ax=ax,
                cbar_kws={"label": "Veri kapsamı (%)"})
    ax.set_title("İl bazında veri kapsama oranı")
    ax.set_ylabel("")
    _save(fig, "veri_kapsama")


def make_all(df: pd.DataFrame, stats: dict):
    fig_daily_profile(df, "pm10")
    fig_daily_profile(df, "nitrogen_dioxide")
    fig_correlation_matrix(df)
    fig_province_ranking(df, "pm10")
    fig_lag_curve(stats, "pm10")
    fig_data_coverage(df)
    log.info("Tüm figürler üretildi: %s", OUT)
