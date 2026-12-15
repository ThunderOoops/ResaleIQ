# ResaleIQ Data Dictionary

The used-device dataset and the smartphone catalog are intentionally kept separate. The catalog's `price_inr` is not a conversion key for the normalized used-price target.

## Used-device dataset

| Column | Type | Meaning |
|---|---|---|
| `device_brand` | string | Manufacturer label as supplied by the used-device dataset. |
| `os` | string | Operating-system family. |
| `screen_size` | float64 | Screen-size measurement in the source dataset; its unusually high values are retained and flagged for review. |
| `4g` | string | Whether 4G support is recorded (yes/no). |
| `5g` | string | Whether 5G support is recorded (yes/no). |
| `rear_camera_mp` | float64 | Rear-camera resolution in megapixels. |
| `front_camera_mp` | float64 | Front-camera resolution in megapixels. |
| `internal_memory` | float64 | Internal storage capacity as recorded by the source. |
| `ram` | float64 | RAM capacity as recorded by the source. |
| `battery` | float64 | Battery capacity as recorded by the source. |
| `weight` | float64 | Device weight as recorded by the source. |
| `release_year` | int64 | Device release year. |
| `days_used` | int64 | Reported days of use. |
| `normalized_used_price` | float64 | Source-provided normalized used price. It is not identified as INR or converted to a currency. |
| `normalized_new_price` | float64 | Source-provided normalized new price; retained for analysis, excluded from prediction inputs. |

## Supporting smartphone catalog

| Column | Type | Meaning |
|---|---|---|
| `smartphone_brand` | string | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `model` | string | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `price_inr` | int64 | Catalog price explicitly labeled INR in the supporting smartphone specifications dataset; not joined to used-device rows. |
| `rating_score` | int64 | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `processor_name` | string | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `processor_brand` | string | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `core_count` | int64 | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `clock_speed_ghz` | float64 | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `ram_gb` | int64 | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `storage_gb` | int64 | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `has_5g` | bool | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `has_nfc` | bool | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `has_ir_blaster` | bool | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `display_inches` | float64 | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `res_width_px` | int64 | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `res_height_px` | int64 | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `refresh_rate_hz` | int64 | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `battery_mah` | int64 | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `fast_charging` | bool | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `charging_watt` | float64 | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `rear_camera_count` | int64 | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `front_camera_count` | int64 | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `rear_camera_main_mp` | float64 | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `front_camera_main_mp` | float64 | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `os_name` | string | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `memory_card_supported` | boolean | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
| `memory_card_type` | str | Smartphone specification or catalog field; see the original dataset documentation for exact semantics. |
