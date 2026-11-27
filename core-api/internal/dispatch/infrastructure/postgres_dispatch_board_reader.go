package infrastructure

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/swiftdrop/core-api/internal/dispatch/application"
	"github.com/swiftdrop/core-api/internal/dispatch/domain"
	"github.com/swiftdrop/core-api/internal/platform/db"
)

// PostgresDispatchBoardReader implements application.DispatchBoardReader with optimized SQL joins.
type PostgresDispatchBoardReader struct {
	db *sql.DB
}

// NewPostgresDispatchBoardReader constructs the reader.
func NewPostgresDispatchBoardReader(db *sql.DB) *PostgresDispatchBoardReader {
	return &PostgresDispatchBoardReader{db: db}
}

// GetUnassignedParcels queries eligible unassigned parcels for a target delivery zone.
func (r *PostgresDispatchBoardReader) GetUnassignedParcels(ctx context.Context, zoneID string) ([]application.UnassignedParcelDTO, error) {
	if r.db == nil {
		return nil, fmt.Errorf("failed to get unassigned parcels: %w", db.ErrNilDB)
	}
	// Query parcels in CREATED or ATTEMPT_FAILED status
	query := `
		SELECT 
			p.id,
			p.tracking_number,
			p.actual_weight_kg AS weight_kg,
			COALESCE(p.dropoff_address->>'city', '') AS recipient_city,
			p.status,
			p.created_at
		FROM parcels p
		WHERE p.status IN ('CREATED', 'ATTEMPT_FAILED')
		  AND ($1 = '' OR p.origin_zone_id = $1 OR p.destination_zone_id = $1)
		ORDER BY p.created_at DESC
		LIMIT 100;
	`

	rows, err := r.db.QueryContext(ctx, query, zoneID)
	if err != nil {
		return nil, fmt.Errorf("failed to query unassigned parcels: %w", err)
	}
	defer rows.Close()

	var list []application.UnassignedParcelDTO
	for rows.Next() {
		var item application.UnassignedParcelDTO
		var createdAt time.Time
		if err := rows.Scan(&item.ID, &item.TrackingNumber, &item.WeightKg, &item.RecipientCity, &item.Status, &createdAt); err != nil {
			return nil, fmt.Errorf("failed to scan unassigned parcel: %w", err)
		}
		item.CreatedAt = createdAt
		list = append(list, item)
	}

	if list == nil {
		list = []application.UnassignedParcelDTO{}
	}

	return list, rows.Err()
}

// GetCourierLoads queries couriers and their active parcel workloads for a zone.
func (r *PostgresDispatchBoardReader) GetCourierLoads(ctx context.Context, zoneID string) ([]application.CourierLoadDTO, error) {
	if r.db == nil {
		return nil, fmt.Errorf("failed to get courier loads: %w", db.ErrNilDB)
	}
	query := `
		SELECT 
			c.user_id,
			COALESCE(u.display_name, c.employee_code) AS courier_name,
			c.employee_code,
			COALESCE(c.current_zone_id, '') AS current_zone_id,
			COUNT(ca.id) FILTER (WHERE ca.status = 'ACTIVE') AS active_count,
			c.max_capacity,
			c.status,
			c.vehicle_type
		FROM couriers c
		INNER JOIN users u ON u.id = c.user_id
		LEFT JOIN courier_assignments ca ON ca.courier_id = c.user_id
		WHERE ($1 = '' OR c.current_zone_id = $1)
		  AND c.is_active = TRUE
		  AND u.status = 'ACTIVE'
		  AND u.deleted_at IS NULL
		GROUP BY c.user_id, u.display_name, c.employee_code, c.current_zone_id, c.max_capacity, c.status, c.vehicle_type
		ORDER BY active_count ASC;
	`

	rows, err := r.db.QueryContext(ctx, query, zoneID)
	if err != nil {
		return nil, fmt.Errorf("failed to query courier workloads: %w", err)
	}
	defer rows.Close()

	var list []application.CourierLoadDTO
	for rows.Next() {
		var item application.CourierLoadDTO
		var statusStr string
		var vehicleStr string

		err := rows.Scan(
			&item.CourierID,
			&item.Name,
			&item.EmployeeCode,
			&item.CurrentZoneID,
			&item.ActiveAssignments,
			&item.MaxCapacity,
			&statusStr,
			&vehicleStr,
		)
		if err != nil {
			return nil, fmt.Errorf("failed to scan courier load: %w", err)
		}

		item.Status = domain.ShiftStatus(statusStr)
		item.VehicleType = domain.VehicleType(vehicleStr)
		list = append(list, item)
	}

	return list, rows.Err()
}

// GetAssignedParcels queries parcels with active courier assignments for the Dispatcher Board.
func (r *PostgresDispatchBoardReader) GetAssignedParcels(ctx context.Context, zoneID string) ([]application.AssignedParcelDTO, error) {
	if r.db == nil {
		return nil, fmt.Errorf("failed to get assigned parcels: %w", db.ErrNilDB)
	}
	query := `
		SELECT 
			p.id,
			p.tracking_number,
			p.actual_weight_kg AS weight_kg,
			COALESCE(p.dropoff_address->>'city', '') AS recipient_city,
			p.status,
			ca.courier_id,
			COALESCE(u.display_name, c.employee_code, '') AS courier_name,
			COALESCE(c.employee_code, '') AS employee_code,
			ca.assigned_at
		FROM parcels p
		JOIN courier_assignments ca ON ca.parcel_id = p.id AND ca.status = 'ACTIVE'
		LEFT JOIN couriers c ON c.user_id = ca.courier_id
		LEFT JOIN users u ON u.id = ca.courier_id
		WHERE p.status IN ('ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY')
		  AND ($1 = '' OR p.origin_zone_id = $1 OR p.destination_zone_id = $1)
		ORDER BY ca.assigned_at DESC
		LIMIT 100;
	`

	rows, err := r.db.QueryContext(ctx, query, zoneID)
	if err != nil {
		return nil, fmt.Errorf("failed to query assigned parcels: %w", err)
	}
	defer rows.Close()

	var list []application.AssignedParcelDTO
	for rows.Next() {
		var item application.AssignedParcelDTO
		var assignedAt time.Time
		if err := rows.Scan(
			&item.ID,
			&item.TrackingNumber,
			&item.WeightKg,
			&item.RecipientCity,
			&item.Status,
			&item.CourierID,
			&item.CourierName,
			&item.EmployeeCode,
			&assignedAt,
		); err != nil {
			return nil, fmt.Errorf("failed to scan assigned parcel: %w", err)
		}
		item.AssignedAt = assignedAt
		list = append(list, item)
	}

	if list == nil {
		list = []application.AssignedParcelDTO{}
	}

	return list, rows.Err()
}
