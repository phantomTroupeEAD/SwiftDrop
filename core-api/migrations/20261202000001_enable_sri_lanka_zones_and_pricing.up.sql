-- Migration: 20261202000001_enable_sri_lanka_zones_and_pricing.up.sql
-- Description: Enable all 22 Sri Lankan district delivery zones and seed distance-tiered
--              pricing rules across all 28 active zones (784 origin -> destination pairs).
--              Existing canonical rules (36 pairs) and ZONE_DEMO_DISABLED remain untouched.

-- 1. Enable all 22 seeded Sri Lankan district zones
UPDATE delivery_zones
SET enabled = TRUE,
    description = REPLACE(description, ' Disabled until pricing rules exist for it.', ''),
    updated_at = NOW()
WHERE id IN (
    'ZONE_AMPARA_01',
    'ZONE_ANURADHAPURA_01',
    'ZONE_BADULLA_01',
    'ZONE_BATTICALOA_01',
    'ZONE_COLOMBO_04',
    'ZONE_GAMPAHA_01',
    'ZONE_HAMBANTOTA_01',
    'ZONE_JAFFNA_01',
    'ZONE_KALUTARA_01',
    'ZONE_KEGALLE_01',
    'ZONE_KURUNEGALA_01',
    'ZONE_MANNAR_01',
    'ZONE_MATALE_01',
    'ZONE_MATARA_01',
    'ZONE_MONERAGALA_01',
    'ZONE_MULLAITIVU_01',
    'ZONE_NUWARA_ELIYA_01',
    'ZONE_POLONNARUWA_01',
    'ZONE_PUTTALAM_01',
    'ZONE_RATNAPURA_01',
    'ZONE_TRINCOMALEE_01',
    'ZONE_VAVUNIYA_01'
);

-- 2. Seed distance-tiered pricing rules for all enabled zones
--    ON CONFLICT DO NOTHING preserves the 36 existing canonical rules.
WITH zone_hubs(zone_id, lat, lng) AS (
    VALUES
        ('ZONE_COLOMBO_01',      6.9344, 79.8428),
        ('ZONE_COLOMBO_02',      6.8965, 79.8588),
        ('ZONE_COLOMBO_03',      6.9147, 79.8778),
        ('ZONE_COLOMBO_04',      6.8400, 79.8712),
        ('ZONE_NEGOMBO_01',      7.2008, 79.8737),
        ('ZONE_GAMPAHA_01',      7.0873, 80.0144),
        ('ZONE_KALUTARA_01',     6.5854, 79.9607),
        ('ZONE_KANDY_01',        7.2906, 80.6337),
        ('ZONE_MATALE_01',       7.4675, 80.6234),
        ('ZONE_NUWARA_ELIYA_01', 6.9497, 80.7891),
        ('ZONE_GALLE_01',        6.0535, 80.2210),
        ('ZONE_MATARA_01',       5.9549, 80.5550),
        ('ZONE_HAMBANTOTA_01',   6.1241, 81.1185),
        ('ZONE_JAFFNA_01',       9.6615, 80.0255),
        ('ZONE_MANNAR_01',       8.9810, 79.9044),
        ('ZONE_VAVUNIYA_01',     8.7514, 80.4971),
        ('ZONE_MULLAITIVU_01',   9.2671, 80.8142),
        ('ZONE_BATTICALOA_01',   7.7170, 81.7010),
        ('ZONE_AMPARA_01',       7.2975, 81.6820),
        ('ZONE_TRINCOMALEE_01',  8.5874, 81.2152),
        ('ZONE_KURUNEGALA_01',   7.4863, 80.3623),
        ('ZONE_PUTTALAM_01',     8.0362, 79.8283),
        ('ZONE_ANURADHAPURA_01', 8.3114, 80.4037),
        ('ZONE_POLONNARUWA_01',  7.9403, 81.0188),
        ('ZONE_BADULLA_01',      6.9934, 81.0550),
        ('ZONE_MONERAGALA_01',   6.8728, 81.3507),
        ('ZONE_RATNAPURA_01',    6.6828, 80.3992),
        ('ZONE_KEGALLE_01',      7.2513, 80.3464)
),
zone_pairs AS (
    SELECT
        oz.zone_id AS origin_zone_id,
        dz.zone_id AS destination_zone_id,
        CASE
            WHEN oz.zone_id = dz.zone_id THEN 0.0
            ELSE 6371.0 * ACOS(LEAST(1.0, GREATEST(-1.0,
                COS(RADIANS(oz.lat)) * COS(RADIANS(dz.lat)) * COS(RADIANS(dz.lng) - RADIANS(oz.lng)) +
                SIN(RADIANS(oz.lat)) * SIN(RADIANS(dz.lat))
            )))
        END AS distance_km
    FROM zone_hubs oz
    CROSS JOIN zone_hubs dz
)
INSERT INTO pricing_rules (
    id,
    version,
    origin_zone_id,
    destination_zone_id,
    base_fee_cents,
    per_kg_rate_cents,
    effective_from,
    effective_until,
    is_active,
    created_at,
    updated_at
)
SELECT
    'rule_' || lower(zp.origin_zone_id) || '_' || lower(zp.destination_zone_id),
    1,
    zp.origin_zone_id,
    zp.destination_zone_id,
    CASE
        WHEN zp.origin_zone_id = zp.destination_zone_id THEN 35000
        WHEN zp.distance_km <= 35.0  THEN 40000
        WHEN zp.distance_km <= 100.0 THEN 45000
        WHEN zp.distance_km <= 200.0 THEN 55000
        ELSE 65000
    END,
    CASE
        WHEN zp.origin_zone_id = zp.destination_zone_id THEN 5000
        WHEN zp.distance_km <= 35.0  THEN 6000
        WHEN zp.distance_km <= 100.0 THEN 7500
        WHEN zp.distance_km <= 200.0 THEN 9500
        ELSE 12000
    END,
    NOW() - INTERVAL '1 year',
    NULL,
    TRUE,
    NOW(),
    NOW()
FROM zone_pairs zp
JOIN delivery_zones oz ON oz.id = zp.origin_zone_id AND oz.enabled = TRUE
JOIN delivery_zones dz ON dz.id = zp.destination_zone_id AND dz.enabled = TRUE
ON CONFLICT (id, version) DO NOTHING;
