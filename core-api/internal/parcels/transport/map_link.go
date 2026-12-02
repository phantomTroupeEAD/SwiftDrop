package transport

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/swiftdrop/core-api/internal/platform/httpx"
)

const (
	maxMapLinkRedirects = 5
	maxMapLinkBodyBytes = 512 * 1024
	mapLinkTimeout      = 5 * time.Second
)

var (
	errInvalidMapURL       = errors.New("invalid or disallowed Google Maps URL")
	errTooManyRedirects    = errors.New("too many redirects while resolving map link")
	errCoordinatesNotFound = errors.New("could not extract coordinates from Google Maps link")

	reBangCoords = regexp.MustCompile(`!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)`)
	reAtCoords   = regexp.MustCompile(`@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)`)
	reQueryCoord = regexp.MustCompile(`(?:[?&]|&amp;|^)(?:q|ll|center)=(-?\d+(?:\.\d+)?)(?:,|%2[Cc])(-?\d+(?:\.\d+)?)`)
	reStaticMap  = regexp.MustCompile(`maps\.googleapis\.com/maps/api/staticmap[^"'<>]*center=(-?\d+(?:\.\d+)?)(?:,|%2[Cc])(-?\d+(?:\.\d+)?)`)
)

// ResolveMapLink godoc
// @Summary      Resolve a Google Maps link into latitude and longitude coordinates
// @Description  Validates the URL against a strict Google Maps host allow-list with SSRF IP protection, follows up to 5 allow-listed redirects if needed, and extracts latitude/longitude coordinates.
// @Tags         parcels
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        request body ResolveMapLinkRequest true "Google Maps URL payload"
// @Success      200 {object} httpx.DataEnvelope "Resolved latitude and longitude"
// @Failure      400 {object} httpx.ErrorEnvelope "Malformed JSON or invalid/disallowed URL"
// @Failure      401 {object} httpx.ErrorEnvelope "Missing or invalid Bearer token"
// @Failure      403 {object} httpx.ErrorEnvelope "Forbidden role"
// @Failure      422 {object} httpx.ErrorEnvelope "Coordinates could not be extracted from the link"
// @Router       /api/v1/locations/resolve-map-link [post]
func (h *Handler) ResolveMapLink(w http.ResponseWriter, r *http.Request) {
	if _, errSpec := requireAuthenticatedPrincipal(r.Context()); errSpec != nil {
		writeErrorSpec(w, r, *errSpec)
		return
	}

	if !isJSONMediaType(r.Header.Get("Content-Type")) {
		httpx.WriteError(w, r, http.StatusUnsupportedMediaType, "UNSUPPORTED_MEDIA_TYPE", "Content-Type must be application/json")
		return
	}

	var req ResolveMapLinkRequest
	if err := httpx.DecodeJSON(w, r, &req, 16*1024); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "INVALID_REQUEST_PAYLOAD", "Malformed JSON request body")
		return
	}

	client := h.mapLinkClient
	if client == nil {
		client = newSSRFSafeMapClient()
	}

	lat, lng, resolvedURL, err := resolveGoogleMapsLink(r.Context(), client, req.URL)
	if err != nil {
		switch {
		case errors.Is(err, errInvalidMapURL), errors.Is(err, errTooManyRedirects):
			httpx.WriteError(w, r, http.StatusBadRequest, "INVALID_MAP_URL", err.Error(), httpx.ErrorDetail{
				Field: "url",
				Issue: "must be an allowed Google Maps URL (maps.app.goo.gl, goo.gl/maps/*, maps.google.com, www.google.com/maps/*)",
			})
		case errors.Is(err, errCoordinatesNotFound):
			httpx.WriteError(w, r, http.StatusUnprocessableEntity, "COORDINATES_NOT_FOUND", "Could not extract latitude and longitude from the provided Google Maps link")
		default:
			httpx.WriteError(w, r, http.StatusBadGateway, "MAP_LINK_RESOLUTION_FAILED", "Failed to resolve Google Maps link")
		}
		return
	}

	_ = httpx.WriteData(w, http.StatusOK, ResolveMapLinkResponse{
		Latitude:    lat,
		Longitude:   lng,
		ResolvedURL: resolvedURL,
	})
}

func resolveGoogleMapsLink(ctx context.Context, client *http.Client, rawURL string) (float64, float64, string, error) {
	parsed, err := validateAllowedMapURL(rawURL)
	if err != nil {
		return 0, 0, "", err
	}

	if lat, lng, ok := extractCoordsFromString(parsed.String()); ok {
		return lat, lng, parsed.String(), nil
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, parsed.String(), nil)
	if err != nil {
		return 0, 0, "", fmt.Errorf("%w: %v", errInvalidMapURL, err)
	}
	req.Header.Set("User-Agent", "SwiftDrop/1.0")
	req.Header.Set("Accept", "text/html,application/xhtml+xml")

	resp, err := client.Do(req)
	if err != nil {
		if errors.Is(err, errTooManyRedirects) || errors.Is(err, errInvalidMapURL) {
			return 0, 0, "", err
		}
		return 0, 0, "", err
	}
	defer resp.Body.Close()

	finalURL := parsed.String()
	if resp.Request != nil && resp.Request.URL != nil {
		if _, err := validateAllowedMapURL(resp.Request.URL.String()); err != nil {
			return 0, 0, "", err
		}
		finalURL = resp.Request.URL.String()
		if lat, lng, ok := extractCoordsFromString(finalURL); ok {
			return lat, lng, finalURL, nil
		}
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxMapLinkBodyBytes))
	if err != nil {
		return 0, 0, "", err
	}

	if lat, lng, ok := extractCoordsFromString(string(body)); ok {
		return lat, lng, finalURL, nil
	}

	return 0, 0, finalURL, errCoordinatesNotFound
}

func validateAllowedMapURL(raw string) (*url.URL, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, fmt.Errorf("%w: url is required", errInvalidMapURL)
	}

	u, err := url.Parse(trimmed)
	if err != nil || !u.IsAbs() {
		return nil, fmt.Errorf("%w: url must be absolute", errInvalidMapURL)
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme != "https" && scheme != "http" {
		return nil, fmt.Errorf("%w: unsupported scheme", errInvalidMapURL)
	}
	if u.User != nil {
		return nil, fmt.Errorf("%w: userinfo is not allowed", errInvalidMapURL)
	}
	if port := u.Port(); port != "" && port != "80" && port != "443" {
		return nil, fmt.Errorf("%w: non-standard port is not allowed", errInvalidMapURL)
	}

	host := strings.ToLower(u.Hostname())
	path := u.EscapedPath()

	switch host {
	case "maps.app.goo.gl", "maps.google.com":
		return u, nil
	case "goo.gl", "www.google.com":
		if path == "/maps" || strings.HasPrefix(path, "/maps/") {
			return u, nil
		}
		return nil, fmt.Errorf("%w: path must start with /maps/", errInvalidMapURL)
	default:
		return nil, fmt.Errorf("%w: host %q is not in the Google Maps allow-list", errInvalidMapURL, host)
	}
}

func extractCoordsFromString(s string) (float64, float64, bool) {
	for _, re := range []*regexp.Regexp{reBangCoords, reAtCoords, reStaticMap, reQueryCoord} {
		matches := re.FindAllStringSubmatch(s, -1)
		for _, m := range matches {
			if len(m) != 3 {
				continue
			}
			lat, err1 := strconv.ParseFloat(m[1], 64)
			lng, err2 := strconv.ParseFloat(m[2], 64)
			if err1 == nil && err2 == nil && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 {
				return lat, lng, true
			}
		}
	}
	return 0, 0, false
}

func newSSRFSafeMapClient() *http.Client {
	dialer := &net.Dialer{
		Timeout: mapLinkTimeout,
		Control: func(network, address string, c syscall.RawConn) error {
			host, _, err := net.SplitHostPort(address)
			if err != nil {
				return err
			}
			ip := net.ParseIP(host)
			if !isPublicIP(ip) {
				return fmt.Errorf("%w: target resolves to a non-public IP address", errInvalidMapURL)
			}
			return nil
		},
	}

	transport := &http.Transport{
		DialContext:           dialer.DialContext,
		TLSHandshakeTimeout:   mapLinkTimeout,
		ResponseHeaderTimeout: mapLinkTimeout,
	}

	return &http.Client{
		Timeout:   mapLinkTimeout,
		Transport: transport,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= maxMapLinkRedirects {
				return errTooManyRedirects
			}
			if _, err := validateAllowedMapURL(req.URL.String()); err != nil {
				return err
			}
			return nil
		},
	}
}

var cgnatCIDR = func() *net.IPNet {
	_, cidr, _ := net.ParseCIDR("100.64.0.0/10")
	return cidr
}()

func isPublicIP(ip net.IP) bool {
	if ip == nil {
		return false
	}
	if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsMulticast() || ip.IsUnspecified() {
		return false
	}
	if cgnatCIDR != nil && cgnatCIDR.Contains(ip) {
		return false
	}
	return true
}

// NearestPostalCode godoc
// @Summary      Find nearest Sri Lankan postal code for coordinates
// @Description  Returns the closest Sri Lankan postal code centroid from postal_code_centroids for the given latitude and longitude.
// @Tags         parcels
// @Produce      json
// @Security     BearerAuth
// @Param        lat query number true "Latitude (-90 to 90)"
// @Param        lng query number true "Longitude (-180 to 180)"
// @Success      200 {object} httpx.DataEnvelope "Nearest postal code and town"
// @Failure      400 {object} httpx.ErrorEnvelope "Invalid lat/lng parameters"
// @Failure      401 {object} httpx.ErrorEnvelope "Missing or invalid Bearer token"
// @Failure      403 {object} httpx.ErrorEnvelope "Forbidden role"
// @Failure      404 {object} httpx.ErrorEnvelope "No postal code centroid found"
// @Router       /api/v1/locations/nearest-postal-code [get]
func (h *Handler) NearestPostalCode(w http.ResponseWriter, r *http.Request) {
	if _, errSpec := requireAuthenticatedPrincipal(r.Context()); errSpec != nil {
		writeErrorSpec(w, r, *errSpec)
		return
	}

	lat, err := strconv.ParseFloat(strings.TrimSpace(r.URL.Query().Get("lat")), 64)
	if err != nil || lat < -90 || lat > 90 {
		httpx.WriteError(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "invalid lat query parameter", httpx.ErrorDetail{Field: "lat", Issue: "must be a number between -90 and 90"})
		return
	}
	lng, err := strconv.ParseFloat(strings.TrimSpace(r.URL.Query().Get("lng")), 64)
	if err != nil || lng < -180 || lng > 180 {
		httpx.WriteError(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "invalid lng query parameter", httpx.ErrorDetail{Field: "lng", Issue: "must be a number between -180 and 180"})
		return
	}

	if h.postalCentroidReader == nil {
		httpx.WriteError(w, r, http.StatusNotFound, "POSTAL_CODE_NOT_FOUND", "postal centroid lookup is not configured")
		return
	}

	nearest, err := h.postalCentroidReader.FindNearest(r.Context(), lat, lng)
	if err != nil {
		httpx.WriteError(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to look up nearest postal code")
		return
	}
	if nearest == nil {
		httpx.WriteError(w, r, http.StatusNotFound, "POSTAL_CODE_NOT_FOUND", "no postal code centroid found")
		return
	}

	_ = httpx.WriteData(w, http.StatusOK, nearest)
}
