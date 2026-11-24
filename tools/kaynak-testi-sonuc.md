# Hava kalitesi kaynak testi

Çalışma zamanı (UTC): 2026-11-24 21:05


## Ülke listesi
- HTTP 200; 'TR' listede: False

## Dataset 1: E2a — güncel, saatlik (doğrulanmamış), PM10, son 7 gün
- HTTP 200
- Ölçüm noktası (dosya) sayısı: **0**

## Dataset 2: E1a — doğrulanmış geçmiş, PM10, son 800 gün
- HTTP 200
- Ölçüm noktası (dosya) sayısı: **343**

- `SPO-TR010113_0005.parquet`
  - Satır: 96430, sütunlar: ['Samplingpoint', 'Pollutant', 'Start', 'End', 'Value', 'Unit', 'AggType', 'Validity', 'Verification', 'ResultTime', 'DataCapture', 'FkObservationLog']
  - En son ölçüm: **2025-12-31 21:00:00+00:00** (7872.1 saat önce)
  - Son değer: [Decimal('5.110000000000000000')]
  ```
       Samplingpoint  Pollutant               Start                 End                Value   Unit AggType  Validity  Verification          ResultTime DataCapture                     FkObservationLog
TR/SPO-TR010113_0005          5 2025-12-31 19:00:00 2025-12-31 20:00:00 9.310000000000000000 ug.m-3    hour         1             1 2026-09-27 15:30:00        None a45efc34-bb71-4533-b738-fe7e59287440
TR/SPO-TR010113_0005          5 2025-12-31 20:00:00 2025-12-31 21:00:00 7.180000000000000000 ug.m-3    hour         1             1 2026-09-27 15:30:00        None a45efc34-bb71-4533-b738-fe7e592874
  ```

- `SPO-TR010541_0005.parquet`
  - Satır: 35062, sütunlar: ['Samplingpoint', 'Pollutant', 'Start', 'End', 'Value', 'Unit', 'AggType', 'Validity', 'Verification', 'ResultTime', 'DataCapture', 'FkObservationLog']
  - En son ölçüm: **2025-12-31 21:00:00+00:00** (7872.1 saat önce)
  - Son değer: [Decimal('15.300000000000000000')]
  ```
       Samplingpoint  Pollutant               Start                 End                 Value   Unit AggType  Validity  Verification          ResultTime DataCapture                     FkObservationLog
TR/SPO-TR010541_0005          5 2025-12-31 19:00:00 2025-12-31 20:00:00 22.750000000000000000 ug.m-3    hour         1             1 2026-09-27 15:30:00        None 69353e28-2a1c-4ea5-86cc-2a1f2b568517
TR/SPO-TR010541_0005          5 2025-12-31 20:00:00 2025-12-31 21:00:00 20.470000000000000000 ug.m-3    hour         1             1 2026-09-27 15:30:00        None 69353e28-2a1c-4ea5-86cc-2a1f2b5
  ```

- `SPO-TR020141_0005.parquet`
  - Satır: 96430, sütunlar: ['Samplingpoint', 'Pollutant', 'Start', 'End', 'Value', 'Unit', 'AggType', 'Validity', 'Verification', 'ResultTime', 'DataCapture', 'FkObservationLog']
  - En son ölçüm: **2025-12-31 21:00:00+00:00** (7872.1 saat önce)
  - Son değer: [Decimal('5.000000000000000000')]
  ```
       Samplingpoint  Pollutant               Start                 End                Value   Unit AggType  Validity  Verification          ResultTime DataCapture                     FkObservationLog
TR/SPO-TR020141_0005          5 2025-12-31 19:00:00 2025-12-31 20:00:00 3.000000000000000000 ug.m-3    hour         1             1 2026-09-27 15:30:00        None 79d9b092-c712-4069-997a-7bfd5200f396
TR/SPO-TR020141_0005          5 2025-12-31 20:00:00 2025-12-31 21:00:00 5.000000000000000000 ug.m-3    hour         1             1 2026-09-27 15:30:00        None 79d9b092-c712-4069-997a-7bfd5200f3
  ```
