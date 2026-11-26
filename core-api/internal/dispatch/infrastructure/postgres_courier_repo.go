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

// PostgresCourierRepository implements application.CourierRepository using PostgreSQL.
type PostgresCourierRepository struct {
	db *sql.DB
}

// NewPostgresCourierRepository constructs the repository.
func NewPostgresCourierRepository(db *sql.DB) *PostgresCourierRepository {
	return &PostgresCourierRepository{db: db}
}

// GetUserRole queries the user's role from the identity store users table.
func (r *PostgresCourierRepository) GetUserRole(ctx context.Context, userID uuid.UUID) (string, bool, error) {
	if r.db == nil {
		return "", false, fmt.Errorf("failed to query user role: %w", db.ErrNilDB)
	}
	query := `SELECT role FROM users WHERE id = $1 AND status = 'ACTIVE' AND deleted_at IS NULL LIMIT 1;`
	var role string
	err := r.db.QueryRowContext(ctx, query, userID).Scan(&role)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return "", false, nil
		}
		return "", false, fmt.Errorf("failed to query user role: %w", err)
	}
	return role, true, nil
}

// GetByID loads a courier profile by user ID.
func (r *PostgresCourierRepository) GetByID(ctx context.Context, userID uuid.UUID) (*domain.Courier, error) {
	if r.db == nil {
		return nil, fmt.Errorf("failed to query courier: %w", db.ErrNilDB)
	}
	query := `
		SELECT user_id, employee_code, vehicle_type, max_capacity, status, current_zone_id, is_active, created_at, updated_at
		FROM couriers
		WHERE user_id = $1;
	`
	return r.scanRow(r.db.QueryRowContext(ctx, query, userID))
}

// GetByIDWithLock acquires an exclusive row lock on the courier row for concurrency safety.
func (r *PostgresCourierRepository) GetByIDWithLock(ctx context.Context, tx *sql.Tx, userID uuid.UUID) (*domain.Courier, error) {
	if tx == nil && r.db == nil {
		return nil, fmt.Errorf("failed to query courier with lock: %w", db.ErrNilDB)
	}
	query := `
		SELECT user_id, employee_code, vehicle_type, max_capacity, status, current_zone_id, is_active, created_at, updated_at
		FROM couriers
		WHERE user_id = $1
		FOR UPDATE;
	`

	var row *sql.Row
	if tx != nil {
		row = tx.QueryRowContext(ctx, query, userID)
	} else {
		row = r.db.QueryRowContext(ctx, query, userID)
	}

	return r.scanRow(row)
}

// Save inserts or updates a courier profile.
func (r *PostgresCourierRepository) Save(ctx context.Context, tx *sql.Tx, c *domain.Courier) error {
	if tx == nil && r.db == nil {
		return fmt.Errorf("failed to save courier: %w", db.ErrNilDB)
	}
	query := `
		INSERT INTO couriers (
			user_id, employee_code, vehicle_type, max_capacity, status, current_zone_id, is_active, created_at, updated_at
		) VALUES (
			$1, $2, $3, $4, $5, $6, $7, $8, $9
		)
		ON CONFLICT (user_id) DO UPDATE SET
			employee_code = EXCLUDED.employee_code,
			vehicle_type = EXCLUDED.vehicle_type,
			max_capacity = EXCLUDED.max_capacity,
			status = EXCLUDED.status,
			current_zone_id = EXCLUDED.current_zone_id,
			is_active = EXCLUDED.is_active,
			updated_at = EXCLUDED.updated_at;
	`

	var err error
	if tx != nil {
		_, err = tx.ExecContext(ctx, query, c.UserID, c.EmployeeCode, string(c.Vehicle), c.MaxCapacity, string(c.Status), c.CurrentZoneID, c.IsActive, c.CreatedAt, c.UpdatedAt)
	} else {
		_, err = r.db.ExecContext(ctx, query, c.UserID, c.EmployeeCode, string(c.Vehicle), c.MaxCapacity, string(c.Status), c.CurrentZoneID, c.IsActive, c.CreatedAt, c.UpdatedAt)
	}

	if err != nil {
		return fmt.Errorf("failed to save courier: %w", err)
	}
	return nil
}

// NextEmployeeCode generates the next sequential courier employee code (e.g., CR-1001).
func (r *PostgresCourierRepository) NextEmployeeCode(ctx context.Context) (string, error) {
	if r.db == nil {
		return "", fmt.Errorf("failed to generate employee code: %w", db.ErrNilDB)
	}
	var seq int64
	if err := r.db.QueryRowContext(ctx, "SELECT nextval('courier_employee_code_seq')").Scan(&seq); err != nil {
		return "", fmt.Errorf("failed to generate employee code: %w", err)
	}
	return fmt.Sprintf("CR-%04d", seq), nil
}

// List queries courier profiles with optional filters.
func (r *PostgresCourierRepository) List(
	ctx context.Context,
	zoneID string,
	status *domain.ShiftStatus,
	vehicleType *domain.VehicleType,
) ([]*domain.Courier, error) {
	if r.db == nil {
		return nil, fmt.Errorf("failed to list couriers: %w", db.ErrNilDB)
	}
	query := `
		SELECT c.user_id, c.employee_code, c.vehicle_type, c.max_capacity, c.status, c.current_zone_id, c.is_active, c.created_at, c.updated_at
		FROM couriers c
		INNER JOIN users u ON u.id = c.user_id
		WHERE ($1 = '' OR c.current_zone_id = $1)
		  AND ($2 = '' OR c.status = $2)
		  AND ($3 = '' OR c.vehicle_type = $3)
		  AND u.status = 'ACTIVE'
		  AND u.deleted_at IS NULL
		ORDER BY c.created_at DESC;
	`

	statusStr := ""
	if status != nil {
		statusStr = string(*status)
	}

	vehicleStr := ""
	if vehicleType != nil {
		vehicleStr = string(*vehicleType)
	}

	rows, err := r.db.QueryContext(ctx, query, zoneID, statusStr, vehicleStr)
	if err != nil {
		return nil, fmt.Errorf("failed to list couriers: %w", err)
	}
	defer rows.Close()

	var list []*domain.Courier
	for rows.Next() {
		c, err := r.scanRows(rows)
		if err != nil {
			return nil, err
		}
		list = append(list, c)
	}

	return list, rows.Err()
}

func (r *PostgresCourierRepository) scanRow(row *sql.Row) (*domain.Courier, error) {
	var c domain.Courier
	var vehicleStr string
	var statusStr string
	var zoneID sql.NullString
	var createdAt, updatedAt time.Time

	err := row.Scan(
		&c.UserID,
		&c.EmployeeCode,
		&vehicleStr,
		&c.MaxCapacity,
		&statusStr,
		&zoneID,
		&c.IsActive,
		&createdAt,
		&updatedAt,
	)
	if err != nil {
		if err == sql.ErrNoRows {
			return nil, nil
		}
		return nil, fmt.Errorf("failed to scan courier row: %w", err)
	}

	c.Vehicle = domain.VehicleType(vehicleStr)
	c.Status = domain.ShiftStatus(statusStr)
	if zoneID.Valid {
		c.CurrentZoneID = zoneID.String
	}
	c.CreatedAt = createdAt
	c.UpdatedAt = updatedAt

	return &c, nil
}

func (r *PostgresCourierRepository) scanRows(rows *sql.Rows) (*domain.Courier, error) {
	var c domain.Courier
	var vehicleStr string
	var statusStr string
	var zoneID sql.NullString
	var createdAt, updatedAt time.Time

	err := rows.Scan(
		&c.UserID,
		&c.EmployeeCode,
		&vehicleStr,
		&c.MaxCapacity,
		&statusStr,
		&zoneID,
		&c.IsActive,
		&createdAt,
		&updatedAt,
	)
	if err != nil {
		return nil, fmt.Errorf("failed to scan courier row: %w", err)
	}

	c.Vehicle = domain.VehicleType(vehicleStr)
	c.Status = domain.ShiftStatus(statusStr)
	if zoneID.Valid {
		c.CurrentZoneID = zoneID.String
	}
	c.CreatedAt = createdAt
	c.UpdatedAt = updatedAt

	return &c, nil
}

// ListCandidates queries active users with role 'COURIER' who do not yet have an active fleet profile in couriers table.
func (r *PostgresCourierRepository) ListCandidates(ctx context.Context) ([]application.CourierCandidateDTO, error) {
	if r.db == nil {
		return nil, fmt.Errorf("failed to query courier candidates: %w", db.ErrNilDB)
	}

	query := `
		SELECT 
			u.id, 
			COALESCE(u.display_name, '') AS display_name, 
			u.email, 
			COALESCE(u.phone, '') AS phone
		FROM users u
		WHERE u.role = 'COURIER'
		  AND u.status = 'ACTIVE'
		  AND u.deleted_at IS NULL
		  AND u.id NOT IN (
			SELECT c.user_id 
			FROM couriers c 
			WHERE c.is_active = TRUE
		  )
		ORDER BY u.display_name ASC;
	`

	rows, err := r.db.QueryContext(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("failed to query courier candidates: %w", err)
	}
	defer rows.Close()

	var candidates []application.CourierCandidateDTO
	for rows.Next() {
		var (
			uid         uuid.UUID
			displayName string
			email       string
			phone       string
		)
		if err := rows.Scan(&uid, &displayName, &email, &phone); err != nil {
			return nil, fmt.Errorf("failed to scan courier candidate: %w", err)
		}
		candidates = append(candidates, application.CourierCandidateDTO{
			UserID:      uid.String(),
			DisplayName: displayName,
			Email:       email,
			Phone:       phone,
		})
	}

	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("row iteration error in courier candidates: %w", err)
	}

	if candidates == nil {
		candidates = []application.CourierCandidateDTO{}
	}

	return candidates, nil
}
