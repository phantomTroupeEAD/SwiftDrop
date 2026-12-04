package transport

import (
	"bytes"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	identityapp "github.com/swiftdrop/core-api/internal/identity/application"
	identitydomain "github.com/swiftdrop/core-api/internal/identity/domain"
	identityinfra "github.com/swiftdrop/core-api/internal/identity/infrastructure"
	identitytransport "github.com/swiftdrop/core-api/internal/identity/transport"
	"github.com/swiftdrop/core-api/internal/parcels/application"
)

func TestValidateAllowedMapURL(t *testing.T) {
	allowed := []string{
		"https://maps.app.goo.gl/abc123",
		"https://goo.gl/maps/xyz789",
		"https://maps.google.com/?q=6.9271,79.8612",
		"https://www.google.com/maps/place/Colombo/@6.9271,79.8612,15z",
		"http://www.google.com/maps?ll=6.9271,79.8612",
	}
	for _, u := range allowed {
		if _, err := validateAllowedMapURL(u); err != nil {
			t.Errorf("expected %q to be allowed, got error: %v", u, err)
		}
	}

	disallowed := []string{
		"",
		"not-a-url",
		"ftp://maps.google.com/place",
		"http://127.0.0.1/maps",
		"http://169.254.169.254/latest/meta-data",
		"https://evil.com/maps/place/@6.9,79.8,15z",
		"https://goo.gl/not-maps",
		"https://www.google.com/search?q=colombo",
		"https://user:pass@maps.google.com/",
		"https://maps.google.com:8443/",
	}
	for _, u := range disallowed {
		if _, err := validateAllowedMapURL(u); err == nil {
			t.Errorf("expected %q to be rejected, but it was allowed", u)
		}
	}
}

func TestIsPublicIP(t *testing.T) {
	nonPublic := []string{
		"127.0.0.1",
		"10.0.0.1",
		"172.16.0.1",
		"192.168.1.1",
		"169.254.169.254",
		"100.64.0.1",
		"0.0.0.0",
		"::1",
		"fc00::1",
		"fe80::1",
	}
	for _, raw := range nonPublic {
		if isPublicIP(net.ParseIP(raw)) {
			t.Errorf("expected %s to be rejected as non-public IP", raw)
		}
	}

	public := []string{"8.8.8.8", "142.250.190.46", "2001:4860:4860::8888"}
	for _, raw := range public {
		if !isPublicIP(net.ParseIP(raw)) {
			t.Errorf("expected %s to be allowed as public IP", raw)
		}
	}
}

func TestExtractCoordsFromString(t *testing.T) {
	cases := []struct {
		name    string
		input   string
		wantOK  bool
		wantLat float64
		wantLng float64
	}{
		{
			name:    "at-coords",
			input:   "https://www.google.com/maps/place/Colombo/@6.927079,79.861243,15z",
			wantOK:  true,
			wantLat: 6.927079,
			wantLng: 79.861243,
		},
		{
			name:    "bang-3d-4d",
			input:   "https://www.google.com/maps/place/Data/!3d7.2906!4d80.6337",
			wantOK:  true,
			wantLat: 7.2906,
			wantLng: 80.6337,
		},
		{
			name:    "query-q",
			input:   "https://maps.google.com/?q=6.0535,80.2210",
			wantOK:  true,
			wantLat: 6.0535,
			wantLng: 80.2210,
		},
		{
			name:    "query-ll",
			input:   "https://maps.google.com/?ll=-6.1234,106.8456",
			wantOK:  true,
			wantLat: -6.1234,
			wantLng: 106.8456,
		},
		{
			name:    "og-image-staticmap",
			input:   `<meta property="og:image" content="https://maps.googleapis.com/maps/api/staticmap?center=6.9271%2C79.8612&amp;zoom=15">`,
			wantOK:  true,
			wantLat: 6.9271,
			wantLng: 79.8612,
		},
		{
			name:   "out-of-range",
			input:  "https://www.google.com/maps/@95.0,200.0,15z",
			wantOK: false,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			lat, lng, ok := extractCoordsFromString(tc.input)
			if ok != tc.wantOK {
				t.Fatalf("got ok=%v, want %v", ok, tc.wantOK)
			}
			if ok && (lat != tc.wantLat || lng != tc.wantLng) {
				t.Fatalf("got (%v, %v), want (%v, %v)", lat, lng, tc.wantLat, tc.wantLng)
			}
		})
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func TestHandler_ResolveMapLink(t *testing.T) {
	tokenProv := identityinfra.NewJWTTokenProvider("test-jwt-secret-key-at-least-32-chars")
	sec := identitytransport.NewSecurityMiddleware(tokenProv)

	parcelHandler, err := NewHandler(
		&application.BookParcelUseCase{},
		&application.GetParcelUseCase{},
		&application.GetParcelHistoryUseCase{},
		&application.ListParcelsUseCase{},
		&fakeMerchantReader{},
	)
	if err != nil {
		t.Fatalf("NewHandler failed: %v", err)
	}

	// Mock transport simulating short-link redirect and og:image HTML extraction
	parcelHandler.mapLinkClient = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			if r.URL.Host == "maps.app.goo.gl" {
				target, _ := http.NewRequest(http.MethodGet, "https://www.google.com/maps/place/Kandy/@7.2906,80.6337,15z", nil)
				return &http.Response{
					StatusCode: http.StatusOK,
					Request:    target,
					Body:       io.NopCloser(strings.NewReader("<html></html>")),
				}, nil
			}
			return &http.Response{
				StatusCode: http.StatusOK,
				Request:    r,
				Body:       io.NopCloser(strings.NewReader(`<meta property="og:image" content="https://maps.googleapis.com/maps/api/staticmap?center=6.0535%2C80.2210&zoom=15">`)),
			}, nil
		}),
	}

	mux := http.NewServeMux()
	RegisterRoutes(mux, parcelHandler, sec)

	customerToken, err := tokenProv.GenerateAccessToken(identityapp.Principal{
		UserID: testCustomerUserID,
		Role:   identitydomain.RoleCustomer,
	})
	if err != nil {
		t.Fatalf("GenerateAccessToken customer failed: %v", err)
	}
	courierToken, err := tokenProv.GenerateAccessToken(identityapp.Principal{
		UserID: testCourierUserID,
		Role:   identitydomain.RoleCourier,
	})
	if err != nil {
		t.Fatalf("GenerateAccessToken courier failed: %v", err)
	}

	// 1. Unauthenticated -> 401
	req := httptest.NewRequest(http.MethodPost, "/api/v1/locations/resolve-map-link", strings.NewReader(`{"url":"https://maps.app.goo.gl/test"}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for unauthenticated request, got %d", rec.Code)
	}

	// 2. Courier role -> 403
	req = httptest.NewRequest(http.MethodPost, "/api/v1/locations/resolve-map-link", strings.NewReader(`{"url":"https://maps.app.goo.gl/test"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+courierToken)
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for courier role, got %d", rec.Code)
	}

	// 3. Disallowed host (SSRF) -> 400
	req = httptest.NewRequest(http.MethodPost, "/api/v1/locations/resolve-map-link", strings.NewReader(`{"url":"http://169.254.169.254/latest/meta-data"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+customerToken)
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for disallowed SSRF URL, got %d", rec.Code)
	}

	// 4. Customer resolves short link -> 200
	bodyBytes, _ := json.Marshal(ResolveMapLinkRequest{URL: "https://maps.app.goo.gl/test"})
	req = httptest.NewRequest(http.MethodPost, "/api/v1/locations/resolve-map-link", bytes.NewReader(bodyBytes))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+customerToken)
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for short link resolution, got %d: %s", rec.Code, rec.Body.String())
	}

	var env struct {
		Data ResolveMapLinkResponse `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("failed to unmarshal response: %v", err)
	}
	if env.Data.Latitude != 7.2906 || env.Data.Longitude != 80.6337 {
		t.Fatalf("expected (7.2906, 80.6337), got (%v, %v)", env.Data.Latitude, env.Data.Longitude)
	}
}
