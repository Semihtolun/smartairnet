/**
 * Haritadaki teknik terimlerin sade açıklamaları ("?" düğmesi, components/Terim.tsx).
 *
 * Kurallar:
 * - 1–2 cümle, konuyu bilmeyen birinin anlayacağı dille.
 * - Sağlık tavsiyesi yok; tavsiye yalnızca ulusal indeksin metninden gelir (lib/aqi.ts).
 * - Karışım yüksekliği bir kirlilik ölçümü DEĞİLDİR: "hava kirli/temiz" denmez.
 * - Aynı kavram sitede her yerde buradaki adla geçer.
 */

export type TerimAnahtari =
  | "karisim"
  | "tikaniklik"
  | "serbestAkis"
  | "pm10"
  | "pm25"
  | "medyan"
  | "olcumGuveni";

export const TERIMLER: Record<TerimAnahtari, { ad: string; aciklama: string }> = {
  karisim: {
    ad: "Karışım yüksekliği",
    aciklama:
      "Havanın yerden yukarı doğru karışabildiği katmanın kalınlığı (metre). Alçakken trafikten ve bacalardan çıkan kirlilik yukarı dağılamaz, yere yakın birikebilir; kirliliğin kendisini ölçmez.",
  },
  tikaniklik: {
    ad: "Tıkanıklık yüzdesi",
    aciklama:
      "Araçların serbest akış hızına göre ne kadar yavaş gittiği. %0 akıcı demektir; %50, araçlar yol boşkenki hızın yarısıyla ilerliyor demektir.",
  },
  serbestAkis: {
    ad: "Serbest akış hızı",
    aciklama:
      "Yol boşken araçların o yolda gittiği hız. Anlık hız bununla karşılaştırılarak tıkanıklık hesaplanır.",
  },
  pm10: {
    ad: "PM10",
    aciklama:
      "Havada asılı duran, çapı 10 mikrometreden küçük toz ve is parçacıkları; bir saç telinden yaklaşık 7 kat ince. Değer, bir metreküp havadaki miktarı mikrogram (µg/m³) olarak verir.",
  },
  pm25: {
    ad: "PM2.5",
    aciklama:
      "PM10'un içindeki daha ince parçacıklar (2,5 mikrometreden küçük); çoğu egzoz ve soba gibi yanmalardan gelir. Türkiye'nin ulusal hava kalitesi indeksinde yer almaz, bu yüzden kategoriyi belirlemez.",
  },
  medyan: {
    ad: "Medyan",
    aciklama:
      "Değerler küçükten büyüğe dizildiğinde ortada kalan değer. Tek bir arızalı istasyonun aşırı yüksek ya da düşük ölçümü sonucu ortalama kadar bozmaz.",
  },
  olcumGuveni: {
    ad: "Ölçüm güveni",
    aciklama:
      "TomTom'un bu değerin ne kadarının o anda yoldan geçen araçlardan geldiğini gösteren oranı. Düşükse değer daha çok o yolun geçmiş ortalamasına dayanır.",
  },
};
