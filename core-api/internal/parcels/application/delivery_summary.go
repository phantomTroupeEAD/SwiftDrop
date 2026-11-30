package application

import (
	"context"
	"errors"
	"io"
	"net/url"
	"strings"

	"github.com/swiftdrop/core-api/internal/parcels/domain"
)

// ErrProofNotFound indicates that no proof-of-delivery photo exists for the requested parcel.
var ErrProofNotFound = errors.New("proof photo not found")

// ProofObjectReader opens a stored proof-of-delivery photo by its storage key.
type ProofObjectReader interface {
	OpenProofPhoto(ctx context.Context, key string) (io.ReadCloser, string, error)
}

// ExtractProofKey normalizes a stored proof_attachment_url or raw key into a storage object key.
func ExtractProofKey(stored string) string {
	raw := strings.TrimSpace(stored)
	if raw == "" {
		return ""
	}
	if strings.HasPrefix(raw, "http://") || strings.HasPrefix(raw, "https://") {
		if u, err := url.Parse(raw); err == nil {
			raw = u.Path
		}
	}
	raw = strings.TrimLeft(raw, "/")
	if idx := strings.LastIndex(raw, "proofs/"); idx != -1 {
		return raw[idx:]
	}
	return raw
}

// AssignedCourierSummary exposes privacy-safe courier details for customer and merchant parcel views.
// It intentionally excludes courier IDs, employee codes, phone numbers, and dispatcher identities.
type AssignedCourierSummary struct {
	Name        string `json:"name"`
	VehicleType string `json:"vehicle_type"`
	AssignedAt  string `json:"assigned_at"`
}

// DeliverySummary exposes proof-of-delivery metadata once a parcel is delivered.
type DeliverySummary struct {
	ReceivedByName string `json:"received_by_name,omitempty"`
	ProofType      string `json:"proof_type,omitempty"`
	ProofURL       string `json:"proof_url,omitempty"`
	DeliveredAt    string `json:"delivered_at"`
}

// ParcelDeliverySummary groups stage-gated courier and delivery proof summaries.
type ParcelDeliverySummary struct {
	Courier  *AssignedCourierSummary
	Delivery *DeliverySummary
}

// DeliverySummaryReader reads non-sensitive courier assignment and delivery proof summaries for a parcel.
type DeliverySummaryReader interface {
	GetSummary(ctx context.Context, parcelID string, status domain.ParcelStatus) (ParcelDeliverySummary, error)
	GetProofKey(ctx context.Context, parcelID string) (string, error)
}

// ShouldExposeCourier reports whether assigned courier details may be shown for the parcel status.
func ShouldExposeCourier(status domain.ParcelStatus) bool {
	switch status {
	case domain.StatusAssigned,
		domain.StatusPickedUp,
		domain.StatusInTransit,
		domain.StatusOutForDelivery,
		domain.StatusDelivered:
		return true
	default:
		return false
	}
}

// ShouldExposeDelivery reports whether proof-of-delivery summary may be shown for the parcel status.
func ShouldExposeDelivery(status domain.ParcelStatus) bool {
	return status == domain.StatusDelivered
}
