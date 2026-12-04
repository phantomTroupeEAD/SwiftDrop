package infrastructure

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
	"time"

	"github.com/swiftdrop/core-api/internal/events"
	"github.com/swiftdrop/core-api/internal/merchants/application"
	parcelsapp "github.com/swiftdrop/core-api/internal/parcels/application"
	parcelsdomain "github.com/swiftdrop/core-api/internal/parcels/domain"
	pricingdomain "github.com/swiftdrop/core-api/internal/pricing/domain"
)

var _ application.ParcelBooking = (*ParcelsBookingAdapter)(nil)

// ParcelsBookingAdapter adapts Member 2's authoritative parcel booking engine
// and repository to satisfy Member 4's ParcelBooking port.
type ParcelsBookingAdapter struct {
	bookUC                *parcelsapp.BookMerchantParcelUseCase
	parcelRepo            parcelsapp.ParcelRepository
	deliverySummaryReader parcelsapp.DeliverySummaryReader
	proofObjectReader     parcelsapp.ProofObjectReader
}

// NewParcelsBookingAdapter constructs a ParcelsBookingAdapter.
func NewParcelsBookingAdapter(
	bookUC *parcelsapp.BookMerchantParcelUseCase,
	parcelRepo parcelsapp.ParcelRepository,
) *ParcelsBookingAdapter {
	return &ParcelsBookingAdapter{
		bookUC:     bookUC,
		parcelRepo: parcelRepo,
	}
}

// WithDeliverySummaryReader attaches an optional read-only courier & delivery proof summary reader.
func (a *ParcelsBookingAdapter) WithDeliverySummaryReader(reader parcelsapp.DeliverySummaryReader) *ParcelsBookingAdapter {
	a.deliverySummaryReader = reader
	return a
}

// WithProofObjectReader attaches an optional storage reader for streaming proof-of-delivery photos.
func (a *ParcelsBookingAdapter) WithProofObjectReader(reader parcelsapp.ProofObjectReader) *ParcelsBookingAdapter {
	a.proofObjectReader = reader
	return a
}

// CreateForMerchant validates the incoming merchant order request, maps it to the authoritative
// merchant booking command, and delegates parcel creation to Member 2's BookMerchantParcelUseCase.
func (a *ParcelsBookingAdapter) CreateForMerchant(
	ctx context.Context,
	merchantID, idemKey, requestHash string,
	req application.OrderRequest,
) (application.OrderResult, bool, error) {
	if a.bookUC == nil {
		return application.OrderResult{}, false, errors.New("parcels booking adapter: nil book use case")
	}

	cleanMerchantID := strings.TrimSpace(merchantID)
	if cleanMerchantID == "" || !events.IsValidUUID(cleanMerchantID) {
		return application.OrderResult{}, false, application.ValidationError{
			Field: "merchant_id",
			Issue: "authenticated merchant ID is invalid or missing",
		}
	}

	// 1. Resolve parcel specification & extract weight
	parcelSpec := req.Parcel
	if parcelSpec.WeightKG <= 0 && parcelSpec.WeightGrams <= 0 && req.Package != nil {
		parcelSpec = *req.Package
	}
	weightKG := parcelSpec.ExtractWeightKG()
	if weightKG <= 0 {
		return application.OrderResult{}, false, application.ValidationError{
			Field: "parcel.weight_kg",
			Issue: "parcel weight_kg must be greater than 0",
		}
	}

	// 2. Extract and strictly validate dimensions (volumetric weight affects pricing)
	length, width, height := parcelSpec.ExtractDimensions()
	if length <= 0 || width <= 0 || height <= 0 {
		return application.OrderResult{}, false, application.ValidationError{
			Field: "parcel.dimensions",
			Issue: "parcel dimensions are required: length, width, and height in cm must be greater than 0",
		}
	}

	// 3. Resolve and validate addresses
	dropoffMap := req.Dropoff
	if len(dropoffMap) == 0 && len(req.Recipient) > 0 {
		dropoffMap = req.Recipient
	}

	pickupAddr, err := extractAddress(req.Pickup, "pickup")
	if err != nil {
		return application.OrderResult{}, false, err
	}

	dropoffAddr, err := extractAddress(dropoffMap, "dropoff")
	if err != nil {
		return application.OrderResult{}, false, err
	}

	// 4. Validate service level
	svcLevel := strings.ToUpper(strings.TrimSpace(req.ServiceLevel))
	if svcLevel != "" {
		if err := pricingdomain.ServiceLevel(svcLevel).Validate(); err != nil {
			return application.OrderResult{}, false, application.ValidationError{
				Field: "service_level",
				Issue: fmt.Sprintf("unsupported service level %q (must be STANDARD, EXPRESS, or SAME_DAY)", req.ServiceLevel),
			}
		}
	}

	// 5. Construct authoritative booking command
	cmd := parcelsapp.BookMerchantParcelCommand{
		MerchantID:     cleanMerchantID,
		ServiceLevel:   svcLevel,
		RecipientName:  dropoffAddr.ContactName,
		RecipientPhone: dropoffAddr.ContactPhone,
		WeightKg:       weightKG,
		Dimensions: parcelsapp.DimensionsDTO{
			LengthCm: length,
			WidthCm:  width,
			HeightCm: height,
		},
		PickupAddress:       pickupAddr,
		DropoffAddress:      dropoffAddr,
		ItemDescription:     parcelSpec.Description,
		SpecialInstructions: strings.TrimSpace(req.MerchantReference),
		CorrelationID:       strings.TrimSpace(req.MerchantReference),
	}

	if strings.TrimSpace(idemKey) != "" {
		cmd.Idempotency = &parcelsapp.IdempotencyInput{
			Key:         strings.TrimSpace(idemKey),
			RequestHash: strings.TrimSpace(requestHash),
			CallerScope: "MERCHANT:" + cleanMerchantID,
			Operation:   parcelsapp.DefaultMerchantBookingOperation,
		}
	}

	// 6. Execute authoritative parcel creation
	res, err := a.bookUC.Execute(ctx, cmd)
	if err != nil {
		if errors.Is(err, parcelsapp.ErrIdempotencyPayloadMismatch) {
			return application.OrderResult{}, false, application.ErrIdempotencyReused
		}
		if errors.Is(err, parcelsdomain.ErrInvalidWeight) {
			return application.OrderResult{}, false, application.ValidationError{
				Field: "parcel.weight_kg",
				Issue: err.Error(),
			}
		}
		if errors.Is(err, parcelsdomain.ErrInvalidDimensions) {
			return application.OrderResult{}, false, application.ValidationError{
				Field: "parcel.dimensions",
				Issue: err.Error(),
			}
		}
		if errors.Is(err, parcelsdomain.ErrInvalidAddress) {
			return application.OrderResult{}, false, application.ValidationError{
				Field: "address",
				Issue: err.Error(),
			}
		}
		if errors.Is(err, parcelsdomain.ErrInvalidZone) {
			return application.OrderResult{}, false, application.ValidationError{
				Field: "zone_id",
				Issue: err.Error(),
			}
		}
		if errors.Is(err, parcelsdomain.ErrInvalidServiceLevel) {
			return application.OrderResult{}, false, application.ValidationError{
				Field: "service_level",
				Issue: err.Error(),
			}
		}
		if errors.Is(err, pricingdomain.ErrTariffNotFound) {
			return application.OrderResult{}, false, application.ValidationError{
				Field: "zones",
				Issue: "no pricing tariff available for route",
			}
		}
		if errors.Is(err, parcelsdomain.ErrInvalidRecipient) {
			return application.OrderResult{}, false, application.ValidationError{
				Field: "dropoff",
				Issue: "recipient contact name and phone are required",
			}
		}
		if errors.Is(err, parcelsdomain.ErrInvalidMerchantID) {
			return application.OrderResult{}, false, application.ValidationError{
				Field: "merchant_id",
				Issue: "invalid merchant id",
			}
		}
		return application.OrderResult{}, false, err
	}

	// 7. Map to Member 4's OrderResult contract
	orderResult := mapParcelToOrderResult(res.Parcel, req.MerchantReference)

	return orderResult, res.Replayed, nil
}

// ListForMerchant retrieves all parcels created by the authenticated merchant tenant,
// ordered newest first, guaranteeing strict tenant isolation.
func (a *ParcelsBookingAdapter) ListForMerchant(ctx context.Context, merchantID string) ([]application.OrderResult, error) {
	if a.parcelRepo == nil {
		return nil, errors.New("parcels booking adapter: nil parcel repository")
	}

	cleanMerchantID := strings.TrimSpace(merchantID)
	if cleanMerchantID == "" || !events.IsValidUUID(cleanMerchantID) {
		return nil, application.ValidationError{
			Field: "merchant_id",
			Issue: "authenticated merchant ID is invalid or missing",
		}
	}

	parcels, err := a.parcelRepo.ListByMerchantID(ctx, nil, cleanMerchantID)
	if err != nil {
		return nil, fmt.Errorf("list parcels for merchant: %w", err)
	}

	out := make([]application.OrderResult, 0, len(parcels))
	for _, p := range parcels {
		out = append(out, mapParcelToOrderResult(p, p.SpecialInstructions))
	}

	return out, nil
}

// GetForMerchant retrieves a single parcel order belonging to the authenticated merchant tenant.
// Missing or foreign parcels return ErrNotFound to prevent cross-tenant existence leakage.
func (a *ParcelsBookingAdapter) GetForMerchant(ctx context.Context, merchantID, parcelID string) (application.OrderDetailResult, error) {
	if a.parcelRepo == nil {
		return application.OrderDetailResult{}, errors.New("parcels booking adapter: nil parcel repository")
	}

	cleanMerchantID := strings.TrimSpace(merchantID)
	if cleanMerchantID == "" || !events.IsValidUUID(cleanMerchantID) {
		return application.OrderDetailResult{}, application.ValidationError{
			Field: "merchant_id",
			Issue: "authenticated merchant ID is invalid or missing",
		}
	}

	cleanParcelID := strings.TrimSpace(parcelID)
	if cleanParcelID == "" || !events.IsValidUUID(cleanParcelID) {
		return application.OrderDetailResult{}, application.ValidationError{
			Field: "parcel_id",
			Issue: "parcel_id must be a valid UUID",
		}
	}

	p, err := a.parcelRepo.FindByID(ctx, nil, cleanParcelID)
	if err != nil {
		if errors.Is(err, parcelsdomain.ErrInvalidParcelID) {
			return application.OrderDetailResult{}, application.ErrNotFound
		}
		return application.OrderDetailResult{}, fmt.Errorf("get parcel for merchant: %w", err)
	}
	if p.MerchantID == nil || *p.MerchantID != cleanMerchantID {
		return application.OrderDetailResult{}, application.ErrNotFound
	}

	detail := mapParcelToOrderDetail(p)
	if a.deliverySummaryReader != nil {
		if summary, sumErr := a.deliverySummaryReader.GetSummary(ctx, p.ID, p.Status); sumErr == nil {
			if summary.Courier != nil {
				detail.Courier = &application.OrderAssignedCourier{
					Name:        summary.Courier.Name,
					VehicleType: summary.Courier.VehicleType,
					AssignedAt:  summary.Courier.AssignedAt,
				}
			}
			if summary.Delivery != nil {
				var proofURL string
				if summary.Delivery.ProofURL != "" {
					proofURL = "/api/v1/merchant/orders/" + p.ID + "/proof"
				}
				detail.Delivery = &application.OrderDeliverySummary{
					ReceivedByName: summary.Delivery.ReceivedByName,
					ProofType:      summary.Delivery.ProofType,
					ProofURL:       proofURL,
					DeliveredAt:    summary.Delivery.DeliveredAt,
				}
			}
		}
	}
	return detail, nil
}

// GetOrderProof verifies merchant ownership and streams the proof-of-delivery photo or signature.
func (a *ParcelsBookingAdapter) GetOrderProof(ctx context.Context, merchantID, parcelID string) (io.ReadCloser, string, error) {
	if _, err := a.GetForMerchant(ctx, merchantID, parcelID); err != nil {
		return nil, "", err
	}
	if a.deliverySummaryReader == nil {
		return nil, "", application.ErrNotFound
	}
	src, err := a.deliverySummaryReader.GetProofSource(ctx, parcelID)
	if err != nil {
		return nil, "", application.ErrNotFound
	}
	if len(src.InlineData) > 0 {
		return io.NopCloser(bytes.NewReader(src.InlineData)), src.ContentType, nil
	}
	if a.proofObjectReader == nil || src.Key == "" {
		return nil, "", application.ErrNotFound
	}
	rc, contentType, err := a.proofObjectReader.OpenProofPhoto(ctx, src.Key)
	if err != nil {
		return nil, "", application.ErrNotFound
	}
	return rc, contentType, nil
}

func addressLines(a parcelsdomain.Address) []string {
	lines := make([]string, 0, 2)
	if strings.TrimSpace(a.StreetLine1) != "" {
		lines = append(lines, a.StreetLine1)
	}
	if strings.TrimSpace(a.StreetLine2) != "" {
		lines = append(lines, a.StreetLine2)
	}
	return lines
}

func mapParcelToOrderDetail(p parcelsdomain.Parcel) application.OrderDetailResult {
	detail := application.OrderDetailResult{
		ParcelID:          p.ID,
		TrackingNumber:    string(p.TrackingNumber),
		MerchantReference: p.SpecialInstructions,
		Status:            string(p.Status),
		ServiceLevel:      string(p.ServiceLevel),
		Pickup: application.OrderAddressSnapshot{
			Name:         p.PickupAddress.ContactName,
			Phone:        p.PickupAddress.ContactPhone,
			AddressLines: addressLines(p.PickupAddress),
			City:         p.PickupAddress.City,
			PostalCode:   p.PickupAddress.PostalCode,
			ZoneID:       p.OriginZoneID,
			Latitude:     p.PickupAddress.Latitude,
			Longitude:    p.PickupAddress.Longitude,
		},
		Dropoff: application.OrderAddressSnapshot{
			Name:         p.RecipientName,
			Phone:        p.RecipientPhone,
			AddressLines: addressLines(p.DropoffAddress),
			City:         p.DropoffAddress.City,
			PostalCode:   p.DropoffAddress.PostalCode,
			ZoneID:       p.DestinationZoneID,
			Latitude:     p.DropoffAddress.Latitude,
			Longitude:    p.DropoffAddress.Longitude,
		},
		Parcel: application.OrderParcelSnapshot{
			WeightKG:    p.Weight.ActualKg,
			LengthCM:    p.Dimensions.LengthCm,
			WidthCM:     p.Dimensions.WidthCm,
			HeightCM:    p.Dimensions.HeightCm,
			Description: p.ItemDescription,
		},
		CreatedAt: p.CreatedAt.Format(time.RFC3339),
	}
	if !p.UpdatedAt.IsZero() {
		detail.UpdatedAt = p.UpdatedAt.Format(time.RFC3339)
	}
	detail.Fee.Currency = p.DeliveryFee.Currency
	detail.Fee.AmountMinor = p.DeliveryFee.Amount
	return detail
}

func mapParcelToOrderResult(p parcelsdomain.Parcel, merchantReference string) application.OrderResult {
	item := application.OrderResult{
		ParcelID:          p.ID,
		TrackingNumber:    string(p.TrackingNumber),
		MerchantReference: merchantReference,
		Status:            string(p.Status),
		ServiceLevel:      string(p.ServiceLevel),
		RecipientName:     p.RecipientName,
		DropoffCity:       p.DropoffAddress.City,
		OriginZoneID:      p.OriginZoneID,
		DestinationZoneID: p.DestinationZoneID,
		CreatedAt:         p.CreatedAt.Format(time.RFC3339),
	}
	item.Fee.Currency = p.DeliveryFee.Currency
	item.Fee.AmountMinor = p.DeliveryFee.Amount
	return item
}

func extractAddress(m map[string]any, prefix string) (parcelsapp.AddressDTO, error) {
	if len(m) == 0 {
		return parcelsapp.AddressDTO{}, application.ValidationError{
			Field: prefix,
			Issue: fmt.Sprintf("%s address is required", prefix),
		}
	}

	getString := func(keys ...string) string {
		for _, k := range keys {
			if v, ok := m[k]; ok && v != nil {
				if s, ok := v.(string); ok && strings.TrimSpace(s) != "" {
					return strings.TrimSpace(s)
				}
			}
		}
		if nested, ok := m["address"]; ok && nested != nil {
			if nm, ok := nested.(map[string]any); ok {
				for _, k := range keys {
					if v, ok := nm[k]; ok && v != nil {
						if s, ok := v.(string); ok && strings.TrimSpace(s) != "" {
							return strings.TrimSpace(s)
						}
					}
				}
			} else if sm, ok := nested.(map[string]string); ok {
				for _, k := range keys {
					if s, ok := sm[k]; ok && strings.TrimSpace(s) != "" {
						return strings.TrimSpace(s)
					}
				}
			}
		}
		return ""
	}

	contactName := getString("contact_name", "name")
	if contactName == "" {
		return parcelsapp.AddressDTO{}, application.ValidationError{
			Field: prefix + ".contact_name",
			Issue: "contact name is required",
		}
	}

	contactPhone := getString("contact_phone", "phone")
	if contactPhone == "" {
		return parcelsapp.AddressDTO{}, application.ValidationError{
			Field: prefix + ".contact_phone",
			Issue: "contact phone is required",
		}
	}

	streetLine1 := getString("street_line_1", "street_line1", "address_line1", "line1", "address")
	if streetLine1 == "" {
		if al, ok := m["address_lines"]; ok && al != nil {
			if arr, ok := al.([]any); ok && len(arr) > 0 {
				if s, ok := arr[0].(string); ok {
					streetLine1 = strings.TrimSpace(s)
				}
			} else if sarr, ok := al.([]string); ok && len(sarr) > 0 {
				streetLine1 = strings.TrimSpace(sarr[0])
			}
		}
	}
	if streetLine1 == "" {
		return parcelsapp.AddressDTO{}, application.ValidationError{
			Field: prefix + ".street_line_1",
			Issue: "street line 1 is required",
		}
	}

	streetLine2 := getString("street_line_2", "street_line2", "address_line2", "line2")
	if streetLine2 == "" {
		if al, ok := m["address_lines"]; ok && al != nil {
			if arr, ok := al.([]any); ok && len(arr) > 1 {
				if s, ok := arr[1].(string); ok {
					streetLine2 = strings.TrimSpace(s)
				}
			} else if sarr, ok := al.([]string); ok && len(sarr) > 1 {
				streetLine2 = strings.TrimSpace(sarr[1])
			}
		}
	}

	city := getString("city")
	if city == "" {
		return parcelsapp.AddressDTO{}, application.ValidationError{
			Field: prefix + ".city",
			Issue: "city is required",
		}
	}

	postalCode := getString("postal_code", "postalCode", "zip")
	if postalCode == "" {
		postalCode = "00100"
	}

	zoneID := getString("zone_id", "zoneId")
	if zoneID == "" {
		return parcelsapp.AddressDTO{}, application.ValidationError{
			Field: prefix + ".zone_id",
			Issue: "zone_id is required",
		}
	}
	if err := parcelsdomain.ValidateZoneID(zoneID); err != nil {
		return parcelsapp.AddressDTO{}, application.ValidationError{
			Field: prefix + ".zone_id",
			Issue: err.Error(),
		}
	}

	instructions := getString("instructions")

	lat, err := extractOptionalCoord(m, prefix, "latitude", "lat")
	if err != nil {
		return parcelsapp.AddressDTO{}, err
	}
	lng, err := extractOptionalCoord(m, prefix, "longitude", "lng", "lon")
	if err != nil {
		return parcelsapp.AddressDTO{}, err
	}

	return parcelsapp.AddressDTO{
		ContactName:  contactName,
		ContactPhone: contactPhone,
		StreetLine1:  streetLine1,
		StreetLine2:  streetLine2,
		City:         city,
		PostalCode:   postalCode,
		ZoneID:       zoneID,
		Instructions: instructions,
		Latitude:     lat,
		Longitude:    lng,
	}, nil
}

func extractOptionalCoord(m map[string]any, prefix string, keys ...string) (*float64, error) {
	lookup := func(src map[string]any) (any, bool) {
		for _, k := range keys {
			if v, ok := src[k]; ok && v != nil {
				return v, true
			}
		}
		return nil, false
	}

	raw, found := lookup(m)
	if !found {
		if nested, ok := m["address"].(map[string]any); ok {
			raw, found = lookup(nested)
		}
	}
	if !found {
		return nil, nil
	}

	var val float64
	switch v := raw.(type) {
	case float64:
		val = v
	case float32:
		val = float64(v)
	case int:
		val = float64(v)
	case int64:
		val = float64(v)
	case string:
		trimmed := strings.TrimSpace(v)
		if trimmed == "" {
			return nil, nil
		}
		parsed, err := strconv.ParseFloat(trimmed, 64)
		if err != nil {
			return nil, application.ValidationError{
				Field: prefix + "." + keys[0],
				Issue: fmt.Sprintf("%s must be a valid number", keys[0]),
			}
		}
		val = parsed
	default:
		return nil, application.ValidationError{
			Field: prefix + "." + keys[0],
			Issue: fmt.Sprintf("%s must be a valid number", keys[0]),
		}
	}

	return &val, nil
}
