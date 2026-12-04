package infrastructure

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/swiftdrop/core-api/internal/parcels/application"
)

// PostgresPostalCentroidReader queries postal_code_centroids for the nearest Sri Lankan postal code.
type PostgresPostalCentroidReader struct {
	db *sql.DB
}

// NewPostgresPostalCentroidReader constructs a PostgresPostalCentroidReader.
func NewPostgresPostalCentroidReader(db *sql.DB) *PostgresPostalCentroidReader {
	return &PostgresPostalCentroidReader{db: db}
}

// FindNearest returns the closest postal code centroid to (lat, lng), or nil when none exist.
func (r *PostgresPostalCentroidReader) FindNearest(ctx context.Context, lat, lng float64) (*application.NearestPostalCode, error) {
	if r == nil || r.db == nil {
		return nil, nil
	}

	const query = `
		SELECT postal_code, town_name, latitude, longitude
		FROM postal_code_centroids
		ORDER BY ((latitude - $1) * (latitude - $1) + (longitude - $2) * (longitude - $2)) ASC
		LIMIT 1`

	var res application.NearestPostalCode
	err := r.db.QueryRowContext(ctx, query, lat, lng).Scan(
		&res.PostalCode,
		&res.TownName,
		&res.Latitude,
		&res.Longitude,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("query nearest postal centroid: %w", err)
	}
	return &res, nil
}
