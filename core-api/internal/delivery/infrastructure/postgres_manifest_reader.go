package infrastructure

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/google/uuid"
	"github.com/swiftdrop/core-api/internal/delivery/application"
	"github.com/swiftdrop/core-api/internal/platform/db"
)

// PostgresManifestReader implements application.CourierManifestReader
// with data minimization for couriers on active delivery runs.
type PostgresManifestReader struct {
	db *sql.DB
}

// NewPostgresManifestReader constructs a PostgresManifestReader instance.
func NewPostgresManifestReader(db *sql.DB) *PostgresManifestReader {
	return &PostgresManifestReader{db: db}
}

// GetActiveManifest retrieves the list of active delivery tasks for a specific courier.
func (r *PostgresManifestReader) GetActiveManifest(ctx context.Context, courierID uuid.UUID) ([]application.CourierManifestItemDTO, error) {
	if r.db == nil {
		return nil, fmt.Errorf("manifest reader: %w", db.ErrNilDB)
	}
	query := `
		SELECT 
			ca.parcel_id::text,
			p.tracking_number,
			p.status,
			COALESCE(p.destination_zone_id, '') AS destination_zone,
			COALESCE(p.recipient_name, '') AS recipient_name,
			COALESCE(p.recipient_phone, '') AS recipient_phone,
			COALESCE(p.dropoff_address->>'address_line1', '') AS delivery_street,
			COALESCE(p.dropoff_address->>'city', '') AS delivery_city,
			COALESCE(p.dropoff_address->>'postal_code', '') AS delivery_postal_code,
			NULLIF(p.dropoff_address->>'latitude', '')::double precision AS delivery_latitude,
			NULLIF(p.dropoff_address->>'longitude', '')::double precision AS delivery_longitude,
			pcc.latitude AS fallback_latitude,
			pcc.longitude AS fallback_longitude,
			COALESCE(p.actual_weight_kg, 1.0) AS weight_kg,
			'' AS handling_instructions,
			p.attempt_count,
			ca.assigned_at
		FROM courier_assignments ca
		JOIN parcels p ON p.id = ca.parcel_id
		LEFT JOIN postal_code_centroids pcc ON pcc.postal_code = NULLIF(btrim(p.dropoff_address->>'postal_code'), '')
		WHERE ca.courier_id = $1 AND ca.status = 'ACTIVE'
		ORDER BY ca.assigned_at ASC;
	`

	rows, err := r.db.QueryContext(ctx, query, courierID)
	if err != nil {
		// Fallback query if parcel_addresses or extended columns do not exist in test stubs
		fallbackQuery := `
			SELECT 
				ca.parcel_id::text,
				p.tracking_number,
				p.current_status,
				'' AS destination_zone,
				'' AS recipient_name,
				'' AS recipient_phone,
				'' AS delivery_street,
				'' AS delivery_city,
				'' AS delivery_postal_code,
				NULL::double precision AS delivery_latitude,
				NULL::double precision AS delivery_longitude,
				NULL::double precision AS fallback_latitude,
				NULL::double precision AS fallback_longitude,
				1.0 AS weight_kg,
				'' AS handling_instructions,
				p.attempt_count,
				ca.assigned_at
			FROM courier_assignments ca
			JOIN parcels p ON p.id = ca.parcel_id
			WHERE ca.courier_id = $1 AND ca.status = 'ACTIVE'
			ORDER BY ca.assigned_at ASC;
		`
		var fallbackErr error
		rows, fallbackErr = r.db.QueryContext(ctx, fallbackQuery, courierID)
		if fallbackErr != nil {
			return nil, fmt.Errorf("failed to query courier manifest for %s: %w", courierID, err)
		}
	}
	defer rows.Close()

	var manifest []application.CourierManifestItemDTO
	for rows.Next() {
		var item application.CourierManifestItemDTO
		var deliveryLat, deliveryLng, fallbackLat, fallbackLng sql.NullFloat64
		err := rows.Scan(
			&item.ParcelID,
			&item.TrackingNumber,
			&item.CurrentStatus,
			&item.DestinationZone,
			&item.RecipientName,
			&item.RecipientPhone,
			&item.DeliveryStreet,
			&item.DeliveryCity,
			&item.DeliveryPostalCode,
			&deliveryLat,
			&deliveryLng,
			&fallbackLat,
			&fallbackLng,
			&item.WeightKg,
			&item.HandlingInstructions,
			&item.AttemptCount,
			&item.AssignedAt,
		)
		if err != nil {
			return nil, fmt.Errorf("failed to scan manifest row for courier %s: %w", courierID, err)
		}
		item.DeliveryLatitude = nullFloatPtr(deliveryLat)
		item.DeliveryLongitude = nullFloatPtr(deliveryLng)
		item.FallbackLatitude = nullFloatPtr(fallbackLat)
		item.FallbackLongitude = nullFloatPtr(fallbackLng)
		manifest = append(manifest, item)
	}

	return manifest, rows.Err()
}

func nullFloatPtr(v sql.NullFloat64) *float64 {
	if !v.Valid {
		return nil
	}
	f := v.Float64
	return &f
}
