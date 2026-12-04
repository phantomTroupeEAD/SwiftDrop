package application

import (
	"context"
	"fmt"
	"strings"

	"github.com/google/uuid"
)

// DeactivateCourierUseCase blocks deactivation if the courier has in-transit parcels
// and auto-unassigns any ASSIGNED (pre-pickup) parcels back to the waiting queue.
type DeactivateCourierUseCase struct {
	activeReader CourierActiveAssignmentsReader
	cancelUC     *CancelAssignmentUseCase
}

// NewDeactivateCourierUseCase constructs the courier deactivation handler.
func NewDeactivateCourierUseCase(activeReader CourierActiveAssignmentsReader, cancelUC *CancelAssignmentUseCase) *DeactivateCourierUseCase {
	return &DeactivateCourierUseCase{
		activeReader: activeReader,
		cancelUC:     cancelUC,
	}
}

// Execute validates no in-transit deliveries exist and cancels all ASSIGNED assignments.
func (uc *DeactivateCourierUseCase) Execute(ctx context.Context, courierID, actorID, reason string) error {
	if uc.activeReader == nil || uc.cancelUC == nil {
		return nil
	}

	courierUUID, err := uuid.Parse(strings.TrimSpace(courierID))
	if err != nil {
		return nil
	}

	active, err := uc.activeReader.ListActiveByCourier(ctx, courierUUID)
	if err != nil {
		return fmt.Errorf("failed to inspect courier active assignments: %w", err)
	}

	// Block if any parcel is already picked up / in transit
	for _, p := range active {
		if p.Status != "ASSIGNED" {
			return fmt.Errorf("%w: parcel %s is in status %s", ErrCourierHasInTransitParcels, p.TrackingNumber, p.Status)
		}
	}

	// Auto-unassign all pre-pickup ASSIGNED parcels
	for _, p := range active {
		if err := uc.cancelUC.Execute(ctx, CancelAssignmentCommand{
			ParcelID:    p.ID,
			CancelledBy: actorID,
			Reason:      reason,
		}); err != nil {
			return fmt.Errorf("failed to auto-unassign parcel %s: %w", p.ID, err)
		}
	}

	return nil
}
