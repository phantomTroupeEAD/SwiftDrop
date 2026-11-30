package application

import (
	"testing"

	"github.com/swiftdrop/core-api/internal/parcels/domain"
)

func TestDeliverySummaryStageGating(t *testing.T) {
	cases := []struct {
		status       domain.ParcelStatus
		wantCourier  bool
		wantDelivery bool
	}{
		{domain.StatusCreated, false, false},
		{domain.StatusAssigned, true, false},
		{domain.StatusPickedUp, true, false},
		{domain.StatusInTransit, true, false},
		{domain.StatusOutForDelivery, true, false},
		{domain.StatusDelivered, true, true},
		{domain.StatusAttemptFailed, false, false},
		{domain.StatusReturned, false, false},
		{domain.StatusCancelled, false, false},
	}

	for _, tc := range cases {
		if got := ShouldExposeCourier(tc.status); got != tc.wantCourier {
			t.Errorf("ShouldExposeCourier(%s) = %v, want %v", tc.status, got, tc.wantCourier)
		}
		if got := ShouldExposeDelivery(tc.status); got != tc.wantDelivery {
			t.Errorf("ShouldExposeDelivery(%s) = %v, want %v", tc.status, got, tc.wantDelivery)
		}
	}
}

func TestExtractProofKey(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"", ""},
		{"proofs/abc_123.jpg", "proofs/abc_123.jpg"},
		{"/api/v1/deliveries/proofs/proofs/abc_123.jpg", "proofs/abc_123.jpg"},
		{"https://acct.r2.cloudflarestorage.com/swiftdrop-proofs/proofs/abc_123.jpg?X-Amz-Signature=xyz", "proofs/abc_123.jpg"},
		{"https://cdn.swiftdrop.io/proofs/2026/11/abc.png", "proofs/2026/11/abc.png"},
	}
	for _, tc := range cases {
		if got := ExtractProofKey(tc.in); got != tc.want {
			t.Errorf("ExtractProofKey(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}
