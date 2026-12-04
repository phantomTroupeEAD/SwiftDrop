package infrastructure

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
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

// ListCourierParcels queries courier header, bucket counts, and paginated assignment history.
func (r *PostgresDispatchBoardReader) ListCourierParcels(
	ctx context.Context,
	courierID uuid.UUID,
	category, search string,
	page, perPage int,
) (*application.CourierParcelsPageDTO, error) {
	if r.db == nil {
		return nil, fmt.Errorf("failed to list courier parcels: %w", db.ErrNilDB)
	}

	var (
		courier    application.CourierLoadDTO
		statusStr  string
		vehicleStr string
	)
	courierQuery := `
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
		WHERE c.user_id = $1
		  AND u.deleted_at IS NULL
		GROUP BY c.user_id, u.display_name, c.employee_code, c.current_zone_id, c.max_capacity, c.status, c.vehicle_type;
	`
	err := r.db.QueryRowContext(ctx, courierQuery, courierID).Scan(
		&courier.CourierID,
		&courier.Name,
		&courier.EmployeeCode,
		&courier.CurrentZoneID,
		&courier.ActiveAssignments,
		&courier.MaxCapacity,
		&statusStr,
		&vehicleStr,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, application.ErrCourierNotFound
		}
		return nil, fmt.Errorf("failed to load courier profile: %w", err)
	}
	courier.Status = domain.ShiftStatus(statusStr)
	courier.VehicleType = domain.VehicleType(vehicleStr)

	var summary application.CourierParcelsSummaryDTO
	summaryQuery := `
		SELECT
			COUNT(*) FILTER (WHERE ca.status = 'ACTIVE' AND p.status = 'ASSIGNED') AS assigned_count,
			COUNT(*) FILTER (WHERE ca.status = 'ACTIVE' AND p.status IN ('PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY')) AS delivering_count,
			COUNT(*) FILTER (WHERE p.status = 'DELIVERED') AS delivered_count,
			COUNT(*) FILTER (WHERE ca.status IN ('CANCELLED', 'REASSIGNED') OR p.status IN ('CANCELLED', 'RETURNED')) AS cancelled_count,
			COUNT(*) AS total_count
		FROM courier_assignments ca
		JOIN parcels p ON p.id = ca.parcel_id
		WHERE ca.courier_id = $1;
	`
	if err := r.db.QueryRowContext(ctx, summaryQuery, courierID).Scan(
		&summary.Assigned,
		&summary.Delivering,
		&summary.Delivered,
		&summary.Cancelled,
		&summary.Total,
	); err != nil {
		return nil, fmt.Errorf("failed to summarize courier parcels: %w", err)
	}

	var totalFiltered int
	countQuery := `
		SELECT COUNT(*)
		FROM courier_assignments ca
		JOIN parcels p ON p.id = ca.parcel_id
		WHERE ca.courier_id = $1
		  AND ($2 = 'ALL' OR (
			CASE
				WHEN ca.status IN ('CANCELLED', 'REASSIGNED') OR p.status IN ('CANCELLED', 'RETURNED') THEN 'CANCELLED'
				WHEN p.status = 'DELIVERED' THEN 'DELIVERED'
				WHEN ca.status = 'ACTIVE' AND p.status = 'ASSIGNED' THEN 'ASSIGNED'
				ELSE 'DELIVERING'
			END
		  ) = $2)
		  AND ($3 = '' OR p.tracking_number ILIKE '%' || $3 || '%' OR COALESCE(p.dropoff_address->>'city', '') ILIKE '%' || $3 || '%' OR COALESCE(p.recipient_name, '') ILIKE '%' || $3 || '%');
	`
	if err := r.db.QueryRowContext(ctx, countQuery, courierID, category, search).Scan(&totalFiltered); err != nil {
		return nil, fmt.Errorf("failed to count filtered courier parcels: %w", err)
	}

	offset := (page - 1) * perPage
	itemsQuery := `
		SELECT
			p.id,
			p.tracking_number,
			p.status,
			ca.status,
			CASE
				WHEN ca.status IN ('CANCELLED', 'REASSIGNED') OR p.status IN ('CANCELLED', 'RETURNED') THEN 'CANCELLED'
				WHEN p.status = 'DELIVERED' THEN 'DELIVERED'
				WHEN ca.status = 'ACTIVE' AND p.status = 'ASSIGNED' THEN 'ASSIGNED'
				ELSE 'DELIVERING'
			END AS category,
			COALESCE(p.recipient_name, '') AS recipient_name,
			COALESCE(p.dropoff_address->>'city', '') AS recipient_city,
			p.actual_weight_kg,
			ca.assigned_at,
			ca.ended_at,
			COALESCE(ca.notes, '') AS notes
		FROM courier_assignments ca
		JOIN parcels p ON p.id = ca.parcel_id
		WHERE ca.courier_id = $1
		  AND ($2 = 'ALL' OR (
			CASE
				WHEN ca.status IN ('CANCELLED', 'REASSIGNED') OR p.status IN ('CANCELLED', 'RETURNED') THEN 'CANCELLED'
				WHEN p.status = 'DELIVERED' THEN 'DELIVERED'
				WHEN ca.status = 'ACTIVE' AND p.status = 'ASSIGNED' THEN 'ASSIGNED'
				ELSE 'DELIVERING'
			END
		  ) = $2)
		  AND ($3 = '' OR p.tracking_number ILIKE '%' || $3 || '%' OR COALESCE(p.dropoff_address->>'city', '') ILIKE '%' || $3 || '%' OR COALESCE(p.recipient_name, '') ILIKE '%' || $3 || '%')
		ORDER BY ca.assigned_at DESC
		LIMIT $4 OFFSET $5;
	`

	rows, err := r.db.QueryContext(ctx, itemsQuery, courierID, category, search, perPage, offset)
	if err != nil {
		return nil, fmt.Errorf("failed to query courier parcels: %w", err)
	}
	defer rows.Close()

	items := make([]application.CourierParcelItemDTO, 0)
	for rows.Next() {
		var item application.CourierParcelItemDTO
		var endedAt sql.NullTime
		if err := rows.Scan(
			&item.ParcelID,
			&item.TrackingNumber,
			&item.ParcelStatus,
			&item.AssignmentStatus,
			&item.Category,
			&item.RecipientName,
			&item.RecipientCity,
			&item.WeightKg,
			&item.AssignedAt,
			&endedAt,
			&item.Notes,
		); err != nil {
			return nil, fmt.Errorf("failed to scan courier parcel: %w", err)
		}
		if endedAt.Valid {
			t := endedAt.Time
			item.EndedAt = &t
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return &application.CourierParcelsPageDTO{
		Courier:    courier,
		Summary:    summary,
		Items:      items,
		Page:       page,
		PerPage:    perPage,
		TotalItems: totalFiltered,
	}, nil
}

// ListActiveByCourier returns all active parcel assignments for a specific courier.
func (r *PostgresDispatchBoardReader) ListActiveByCourier(ctx context.Context, courierID uuid.UUID) ([]application.AssignedParcelDTO, error) {
	if r.db == nil {
		return nil, fmt.Errorf("failed to list active assignments by courier: %w", db.ErrNilDB)
	}
	query := `
		SELECT
			p.id,
			p.tracking_number,
			p.actual_weight_kg AS weight_kg,
			COALESCE(p.dropoff_address->>'city', '') AS recipient_city,
			p.status,
			ca.courier_id
		FROM courier_assignments ca
		JOIN parcels p ON p.id = ca.parcel_id
		WHERE ca.courier_id = $1
		  AND ca.status = 'ACTIVE'
		ORDER BY ca.assigned_at ASC;
	`
	rows, err := r.db.QueryContext(ctx, query, courierID)
	if err != nil {
		return nil, fmt.Errorf("failed to query active assignments for courier: %w", err)
	}
	defer rows.Close()

	var list []application.AssignedParcelDTO
	for rows.Next() {
		var item application.AssignedParcelDTO
		if err := rows.Scan(&item.ID, &item.TrackingNumber, &item.WeightKg, &item.RecipientCity, &item.Status, &item.CourierID); err != nil {
			return nil, fmt.Errorf("failed to scan active courier assignment: %w", err)
		}
		list = append(list, item)
	}
	return list, rows.Err()
}

// GetParcelParticipants queries sender, merchant, assigned courier, dispatcher, and history actor names for a parcel.
func (r *PostgresDispatchBoardReader) GetParcelParticipants(ctx context.Context, parcelID uuid.UUID) (*application.ParcelParticipantsDTO, error) {
	if r.db == nil {
		return nil, fmt.Errorf("failed to get parcel participants: %w", db.ErrNilDB)
	}

	out := &application.ParcelParticipantsDTO{
		ParcelID:   parcelID.String(),
		ActorNames: make(map[string]string),
	}

	var (
		senderID     sql.NullString
		senderName   sql.NullString
		senderEmail  sql.NullString
		senderPhone  sql.NullString
		merchantName sql.NullString
	)
	parcelQuery := `
		SELECT
			p.sender_id::text,
			COALESCE(u.display_name, '') AS sender_name,
			COALESCE(u.email, '') AS sender_email,
			COALESCE(u.phone, '') AS sender_phone,
			COALESCE(m.business_name, '') AS merchant_name
		FROM parcels p
		LEFT JOIN users u ON u.id = p.sender_id
		LEFT JOIN merchants m ON m.id::text = p.merchant_id::text
		WHERE p.id = $1;
	`
	if err := r.db.QueryRowContext(ctx, parcelQuery, parcelID).Scan(
		&senderID, &senderName, &senderEmail, &senderPhone, &merchantName,
	); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, application.ErrParcelNotFound
		}
		return nil, fmt.Errorf("failed to query parcel sender: %w", err)
	}

	if senderID.Valid && senderID.String != "" {
		out.Sender = &application.ParcelParticipantDTO{
			ID:    senderID.String,
			Name:  senderName.String,
			Email: senderEmail.String,
			Phone: senderPhone.String,
		}
		if senderName.String != "" {
			out.ActorNames[senderID.String] = senderName.String
		}
	}
	if merchantName.Valid {
		out.MerchantName = merchantName.String
	}

	var (
		courierID, courierName, empCode, courierPhone, vehicleType string
		dispID, dispName, dispEmail, dispRole                      string
		assignedAt                                                 time.Time
	)
	asgnQuery := `
		SELECT
			ca.courier_id::text,
			COALESCE(NULLIF(cu.display_name, ''), c.employee_code, '') AS courier_name,
			COALESCE(c.employee_code, '') AS employee_code,
			COALESCE(cu.phone, '') AS courier_phone,
			COALESCE(c.vehicle_type, '') AS vehicle_type,
			COALESCE(ca.assigned_by::text, '') AS assigned_by_id,
			COALESCE(NULLIF(du.display_name, ''), du.email, '') AS dispatcher_name,
			COALESCE(du.email, '') AS dispatcher_email,
			COALESCE(du.role, 'DISPATCHER') AS dispatcher_role,
			ca.assigned_at
		FROM courier_assignments ca
		LEFT JOIN couriers c ON c.user_id = ca.courier_id
		LEFT JOIN users cu ON cu.id = ca.courier_id
		LEFT JOIN users du ON du.id = ca.assigned_by
		WHERE ca.parcel_id = $1
		ORDER BY (ca.status = 'ACTIVE') DESC, ca.assigned_at DESC
		LIMIT 1;
	`
	err := r.db.QueryRowContext(ctx, asgnQuery, parcelID).Scan(
		&courierID, &courierName, &empCode, &courierPhone, &vehicleType,
		&dispID, &dispName, &dispEmail, &dispRole, &assignedAt,
	)
	if err == nil {
		out.Courier = &application.ParcelCourierParticipantDTO{
			ID:           courierID,
			Name:         courierName,
			EmployeeCode: empCode,
			Phone:        courierPhone,
			VehicleType:  vehicleType,
		}
		out.AssignedAt = &assignedAt
		if dispID != "" {
			out.AssignedBy = &application.ParcelParticipantDTO{
				ID:    dispID,
				Name:  dispName,
				Email: dispEmail,
				Role:  dispRole,
			}
			if dispName != "" {
				out.ActorNames[dispID] = dispName
			}
		}
		if courierName != "" {
			out.ActorNames[courierID] = courierName
		}
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, fmt.Errorf("failed to query parcel assignment participants: %w", err)
	}

	// Fallback 1: if no courier_assignments row exists, check delivery_attempts for the courier.
	if out.Courier == nil {
		var daCourierID, daName, daEmpCode, daPhone, daVehicle string
		daErr := r.db.QueryRowContext(ctx, `
			SELECT
				da.courier_id::text,
				COALESCE(NULLIF(cu.display_name, ''), c.employee_code, '') AS courier_name,
				COALESCE(c.employee_code, '') AS employee_code,
				COALESCE(cu.phone, '') AS courier_phone,
				COALESCE(c.vehicle_type, '') AS vehicle_type
			FROM delivery_attempts da
			LEFT JOIN couriers c ON c.user_id = da.courier_id
			LEFT JOIN users cu ON cu.id = da.courier_id
			WHERE da.parcel_id = $1
			ORDER BY da.attempt_number DESC, da.attempted_at DESC
			LIMIT 1;
		`, parcelID).Scan(&daCourierID, &daName, &daEmpCode, &daPhone, &daVehicle)
		if daErr == nil && daCourierID != "" {
			out.Courier = &application.ParcelCourierParticipantDTO{
				ID:           daCourierID,
				Name:         daName,
				EmployeeCode: daEmpCode,
				Phone:        daPhone,
				VehicleType:  daVehicle,
			}
			if daName != "" {
				out.ActorNames[daCourierID] = daName
			}
		}
	}

	// Fallback 2: if no dispatcher was resolved from courier_assignments, check parcel_status_history for ASSIGNED.
	if out.AssignedBy == nil {
		var histDispID, histDispName, histDispEmail, histDispRole string
		var histOccurredAt time.Time
		histErr := r.db.QueryRowContext(ctx, `
			SELECT
				h.actor_id,
				COALESCE(NULLIF(u.display_name, ''), u.email, '') AS dispatcher_name,
				COALESCE(u.email, '') AS dispatcher_email,
				COALESCE(NULLIF(u.role, ''), h.actor_role, 'DISPATCHER') AS dispatcher_role,
				h.occurred_at
			FROM parcel_status_history h
			LEFT JOIN users u ON u.id::text = h.actor_id
			WHERE h.parcel_id = $1
			  AND h.to_status = 'ASSIGNED'
			  AND h.actor_id IS NOT NULL
			  AND h.actor_id <> ''
			ORDER BY h.occurred_at DESC
			LIMIT 1;
		`, parcelID).Scan(&histDispID, &histDispName, &histDispEmail, &histDispRole, &histOccurredAt)
		if histErr == nil && histDispID != "" {
			out.AssignedBy = &application.ParcelParticipantDTO{
				ID:    histDispID,
				Name:  histDispName,
				Email: histDispEmail,
				Role:  histDispRole,
			}
			if out.AssignedAt == nil {
				out.AssignedAt = &histOccurredAt
			}
			if histDispName != "" {
				out.ActorNames[histDispID] = histDispName
			}
		}
	}

	actorRows, err := r.db.QueryContext(ctx, `
		SELECT DISTINCT h.actor_id, COALESCE(NULLIF(u.display_name, ''), u.email, '')
		FROM parcel_status_history h
		JOIN users u ON u.id::text = h.actor_id
		WHERE h.parcel_id = $1
		  AND h.actor_id IS NOT NULL
		  AND h.actor_id <> '';
	`, parcelID)
	if err == nil {
		defer actorRows.Close()
		for actorRows.Next() {
			var aid, aname string
			if scanErr := actorRows.Scan(&aid, &aname); scanErr == nil && aid != "" && aname != "" {
				out.ActorNames[aid] = aname
			}
		}
	}

	return out, nil
}
