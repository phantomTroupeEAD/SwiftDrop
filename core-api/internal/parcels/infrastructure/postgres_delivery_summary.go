package infrastructure

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/swiftdrop/core-api/internal/parcels/application"
	"github.com/swiftdrop/core-api/internal/parcels/domain"
)

// PostgresDeliverySummaryReader queries non-sensitive courier assignment and delivery proof summaries.
type PostgresDeliverySummaryReader struct {
	db *sql.DB
}

// NewPostgresDeliverySummaryReader constructs a new PostgresDeliverySummaryReader.
func NewPostgresDeliverySummaryReader(db *sql.DB) *PostgresDeliverySummaryReader {
	return &PostgresDeliverySummaryReader{db: db}
}

// GetSummary returns stage-gated courier and proof-of-delivery summaries for a parcel.
func (r *PostgresDeliverySummaryReader) GetSummary(ctx context.Context, parcelID string, status domain.ParcelStatus) (application.ParcelDeliverySummary, error) {
	if r == nil || r.db == nil || !application.ShouldExposeCourier(status) {
		return application.ParcelDeliverySummary{}, nil
	}

	cleanID := strings.TrimSpace(parcelID)
	if cleanID == "" {
		return application.ParcelDeliverySummary{}, nil
	}

	var out application.ParcelDeliverySummary

	const courierSQL = `
		SELECT
			COALESCE(NULLIF(TRIM(u.display_name), ''), 'Assigned Courier') AS courier_name,
			c.vehicle_type,
			COALESCE(NULLIF(TRIM(u.phone), ''), '') AS courier_phone,
			ca.assigned_at
		FROM courier_assignments ca
		JOIN couriers c ON c.user_id = ca.courier_id
		JOIN users u ON u.id = ca.courier_id
		WHERE ca.parcel_id = $1
		  AND ca.status IN ('ACTIVE', 'COMPLETED')
		ORDER BY ca.assigned_at DESC
		LIMIT 1;
	`

	var (
		name         string
		vehicleType  string
		courierPhone string
		assignedAt   time.Time
	)
	err := r.db.QueryRowContext(ctx, courierSQL, cleanID).Scan(&name, &vehicleType, &courierPhone, &assignedAt)
	if err == nil {
		var exposedPhone string
		if application.ShouldExposeCourierPhone(status) {
			exposedPhone = courierPhone
		}
		out.Courier = &application.AssignedCourierSummary{
			Name:        name,
			VehicleType: vehicleType,
			Phone:       exposedPhone,
			AssignedAt:  assignedAt.UTC().Format(time.RFC3339),
		}
	} else if !errors.Is(err, sql.ErrNoRows) {
		return application.ParcelDeliverySummary{}, fmt.Errorf("query assigned courier summary: %w", err)
	}

	if application.ShouldExposeDelivery(status) {
		const deliverySQL = `
			SELECT
				COALESCE(received_by_name, ''),
				COALESCE(proof_type, ''),
				COALESCE(proof_attachment_url, ''),
				COALESCE(proof_signature_data, ''),
				attempted_at
			FROM delivery_attempts
			WHERE parcel_id = $1
			  AND outcome = 'SUCCESS'
			ORDER BY attempted_at DESC
			LIMIT 1;
		`
		var (
			receivedBy    string
			proofType     string
			proofURL      string
			signatureData string
			deliveredAt   time.Time
		)
		dErr := r.db.QueryRowContext(ctx, deliverySQL, cleanID).Scan(&receivedBy, &proofType, &proofURL, &signatureData, &deliveredAt)
		if dErr == nil {
			cleanProofType := strings.TrimSpace(proofType)
			var exposedURL string
			if (cleanProofType == "PHOTO" && strings.TrimSpace(proofURL) != "") ||
				(cleanProofType == "SIGNATURE" && strings.TrimSpace(signatureData) != "") {
				exposedURL = "/api/v1/parcels/" + cleanID + "/proof"
			}
			out.Delivery = &application.DeliverySummary{
				ReceivedByName: strings.TrimSpace(receivedBy),
				ProofType:      cleanProofType,
				ProofURL:       exposedURL,
				DeliveredAt:    deliveredAt.UTC().Format(time.RFC3339),
			}
		} else if !errors.Is(dErr, sql.ErrNoRows) {
			return application.ParcelDeliverySummary{}, fmt.Errorf("query delivery summary: %w", dErr)
		}
	}

	return out, nil
}

// GetProofSource returns either the storage key (for PHOTO) or inline SVG bytes (for SIGNATURE).
func (r *PostgresDeliverySummaryReader) GetProofSource(ctx context.Context, parcelID string) (application.ProofSource, error) {
	if r == nil || r.db == nil {
		return application.ProofSource{}, application.ErrProofNotFound
	}
	cleanID := strings.TrimSpace(parcelID)
	if cleanID == "" {
		return application.ProofSource{}, application.ErrProofNotFound
	}

	const q = `
		SELECT
			COALESCE(proof_type, ''),
			COALESCE(proof_attachment_url, ''),
			COALESCE(proof_signature_data, '')
		FROM delivery_attempts
		WHERE parcel_id = $1
		  AND outcome = 'SUCCESS'
		  AND (
			(proof_type = 'PHOTO' AND COALESCE(proof_attachment_url, '') <> '') OR
			(proof_type = 'SIGNATURE' AND COALESCE(proof_signature_data, '') <> '')
		  )
		ORDER BY attempted_at DESC
		LIMIT 1;
	`
	var proofType, rawURL, rawSig string
	err := r.db.QueryRowContext(ctx, q, cleanID).Scan(&proofType, &rawURL, &rawSig)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return application.ProofSource{}, application.ErrProofNotFound
		}
		return application.ProofSource{}, fmt.Errorf("query proof source: %w", err)
	}

	if strings.TrimSpace(proofType) == "SIGNATURE" {
		svgBytes, decErr := application.DecodeSignatureSVG(rawSig)
		if decErr != nil {
			return application.ProofSource{}, decErr
		}
		return application.ProofSource{
			InlineData:  svgBytes,
			ContentType: "image/svg+xml",
		}, nil
	}

	key := application.ExtractProofKey(rawURL)
	if key == "" {
		return application.ProofSource{}, application.ErrProofNotFound
	}
	return application.ProofSource{Key: key}, nil
}

// GetProofKey returns the normalized storage key for a parcel's proof-of-delivery photo.
func (r *PostgresDeliverySummaryReader) GetProofKey(ctx context.Context, parcelID string) (string, error) {
	if r == nil || r.db == nil {
		return "", application.ErrProofNotFound
	}
	cleanID := strings.TrimSpace(parcelID)
	if cleanID == "" {
		return "", application.ErrProofNotFound
	}

	const q = `
		SELECT COALESCE(proof_attachment_url, '')
		FROM delivery_attempts
		WHERE parcel_id = $1
		  AND outcome = 'SUCCESS'
		  AND proof_type = 'PHOTO'
		  AND COALESCE(proof_attachment_url, '') <> ''
		ORDER BY attempted_at DESC
		LIMIT 1;
	`
	var raw string
	err := r.db.QueryRowContext(ctx, q, cleanID).Scan(&raw)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return "", application.ErrProofNotFound
		}
		return "", fmt.Errorf("query proof attachment key: %w", err)
	}

	key := application.ExtractProofKey(raw)
	if key == "" {
		return "", application.ErrProofNotFound
	}
	return key, nil
}
