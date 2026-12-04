package application

import (
	"context"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/swiftdrop/core-api/internal/dispatch/domain"
)

// GetDispatchBoardQueryHandler aggregates unassigned parcel queues and active courier workloads for a delivery zone.
type GetDispatchBoardQueryHandler struct {
	boardReader DispatchBoardReader
}

// NewGetDispatchBoardQueryHandler constructs the query handler.
func NewGetDispatchBoardQueryHandler(boardReader DispatchBoardReader) *GetDispatchBoardQueryHandler {
	return &GetDispatchBoardQueryHandler{boardReader: boardReader}
}

// Execute retrieves unassigned parcels and courier workloads for the target zone.
func (h *GetDispatchBoardQueryHandler) Execute(ctx context.Context, zoneID string) (*DispatchBoardDTO, error) {
	trimmedZone := strings.TrimSpace(zoneID)

	unassigned, err := h.boardReader.GetUnassignedParcels(ctx, trimmedZone)
	if err != nil {
		return nil, err
	}
	if unassigned == nil {
		unassigned = []UnassignedParcelDTO{}
	}

	couriers, err := h.boardReader.GetCourierLoads(ctx, trimmedZone)
	if err != nil {
		return nil, err
	}
	if couriers == nil {
		couriers = []CourierLoadDTO{}
	}

	var assigned []AssignedParcelDTO
	if ar, ok := h.boardReader.(AssignedParcelsReader); ok {
		assignedList, err := ar.GetAssignedParcels(ctx, trimmedZone)
		if err != nil {
			return nil, err
		}
		assigned = assignedList
	}
	if assigned == nil {
		assigned = []AssignedParcelDTO{}
	}

	return &DispatchBoardDTO{
		ZoneID:            trimmedZone,
		UnassignedParcels: unassigned,
		AssignedParcels:   assigned,
		ActiveCouriers:    couriers,
	}, nil
}

// ListCouriersQueryHandler lists couriers with optional zone, status, and vehicle filters.
type ListCouriersQueryHandler struct {
	courierRepo CourierRepository
}

// NewListCouriersQueryHandler constructs the query handler.
func NewListCouriersQueryHandler(courierRepo CourierRepository) *ListCouriersQueryHandler {
	return &ListCouriersQueryHandler{courierRepo: courierRepo}
}

// Execute retrieves matching courier profiles.
func (h *ListCouriersQueryHandler) Execute(
	ctx context.Context,
	zoneID string,
	status *domain.ShiftStatus,
	vehicleType *domain.VehicleType,
) ([]*domain.Courier, error) {
	return h.courierRepo.List(ctx, zoneID, status, vehicleType)
}

// GetCourierParcelsQueryHandler retrieves a courier's parcels across all operational buckets.
type GetCourierParcelsQueryHandler struct {
	reader CourierParcelsReader
}

// NewGetCourierParcelsQueryHandler constructs the courier parcels query handler.
func NewGetCourierParcelsQueryHandler(reader CourierParcelsReader) *GetCourierParcelsQueryHandler {
	return &GetCourierParcelsQueryHandler{reader: reader}
}

// Execute validates inputs and returns paginated parcels + summary counts for a courier.
func (h *GetCourierParcelsQueryHandler) Execute(
	ctx context.Context,
	courierIDStr, category, query string,
	page, perPage int,
) (*CourierParcelsPageDTO, error) {
	courierUUID, err := uuid.Parse(strings.TrimSpace(courierIDStr))
	if err != nil {
		return nil, fmt.Errorf("%w: invalid courier_id format", ErrInvalidCommand)
	}

	cat := strings.ToUpper(strings.TrimSpace(category))
	switch cat {
	case "", "ALL":
		cat = "ALL"
	case "ASSIGNED", "DELIVERING", "DELIVERED", "CANCELLED":
	default:
		return nil, fmt.Errorf("%w: invalid category %q", ErrInvalidCommand, category)
	}

	if page < 1 {
		page = 1
	}
	if perPage <= 0 {
		perPage = 20
	} else if perPage > 100 {
		perPage = 100
	}

	return h.reader.ListCourierParcels(ctx, courierUUID, cat, strings.TrimSpace(query), page, perPage)
}

// GetParcelParticipantsQueryHandler retrieves involved people (sender, courier, dispatcher) for a parcel.
type GetParcelParticipantsQueryHandler struct {
	reader ParcelParticipantsReader
}

// NewGetParcelParticipantsQueryHandler constructs the parcel participants query handler.
func NewGetParcelParticipantsQueryHandler(reader ParcelParticipantsReader) *GetParcelParticipantsQueryHandler {
	return &GetParcelParticipantsQueryHandler{reader: reader}
}

// Execute validates parcelID and returns resolved participant details.
func (h *GetParcelParticipantsQueryHandler) Execute(ctx context.Context, parcelIDStr string) (*ParcelParticipantsDTO, error) {
	parcelUUID, err := uuid.Parse(strings.TrimSpace(parcelIDStr))
	if err != nil {
		return nil, fmt.Errorf("%w: invalid parcel_id format", ErrInvalidCommand)
	}
	return h.reader.GetParcelParticipants(ctx, parcelUUID)
}
