package application

import (
	"testing"

	"github.com/swiftdrop/core-api/internal/parcels/domain"
)

func TestDeliverySummaryStageGating(t *testing.T) {
	cases := []struct {
		status           domain.ParcelStatus
		wantCourier      bool
		wantCourierPhone bool
		wantDelivery     bool
	}{
		{domain.StatusCreated, false, false, false},
		{domain.StatusAssigned, true, true, false},
		{domain.StatusPickedUp, true, true, false},
		{domain.StatusInTransit, true, true, false},
		{domain.StatusOutForDelivery, true, true, false},
		{domain.StatusDelivered, true, false, true},
		{domain.StatusAttemptFailed, false, false, false},
		{domain.StatusReturned, false, false, false},
		{domain.StatusCancelled, false, false, false},
	}

	for _, tc := range cases {
		if got := ShouldExposeCourier(tc.status); got != tc.wantCourier {
			t.Errorf("ShouldExposeCourier(%s) = %v, want %v", tc.status, got, tc.wantCourier)
		}
		if got := ShouldExposeCourierPhone(tc.status); got != tc.wantCourierPhone {
			t.Errorf("ShouldExposeCourierPhone(%s) = %v, want %v", tc.status, got, tc.wantCourierPhone)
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

func TestDecodeSignatureSVG(t *testing.T) {
	rawSVG := `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><path d="M 0 0 L 10 10" stroke="currentColor"/></svg>`
	encoded := "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iNTAiPjxwYXRoIGQ9Ik0gMCAwIEwgMTAgMTAiIHN0cm9rZT0iY3VycmVudENvbG9yIi8+PC9zdmc+"

	got, err := DecodeSignatureSVG(encoded)
	if err != nil {
		t.Fatalf("unexpected error decoding base64 SVG: %v", err)
	}
	if string(got) == "" || string(got) == rawSVG {
		// Expect currentColor to be normalized to #15171c
		t.Fatalf("expected stroke=\"currentColor\" to be normalized, got %q", string(got))
	}

	if _, err := DecodeSignatureSVG("not-an-svg"); err == nil {
		t.Fatal("expected error for non-SVG input")
	}
	if _, err := DecodeSignatureSVG("data:image/svg+xml;base64,!!!invalid!!!"); err == nil {
		t.Fatal("expected error for invalid base64")
	}
}
