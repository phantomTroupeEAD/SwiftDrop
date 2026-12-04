package application_test

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/swiftdrop/core-api/internal/dispatch/application"
	"github.com/swiftdrop/core-api/internal/dispatch/domain"
)

type stubCourierActiveReader struct {
	items []application.AssignedParcelDTO
}

func (s *stubCourierActiveReader) ListActiveByCourier(_ context.Context, _ uuid.UUID) ([]application.AssignedParcelDTO, error) {
	return s.items, nil
}

func TestDeactivateCourierUseCase(t *testing.T) {
	ctx := context.Background()
	txMgr := &MockTransactionManager{}
	courierRepo := NewMockCourierRepository()
	asgnRepo := NewMockAssignmentRepository()
	parcelUpdater := NewMockParcelLifecycleUpdater()
	outbox := &MockOutboxWriter{}

	courierID := uuid.New()
	courier, _ := domain.NewCourier(courierID, "CR-888", domain.VehicleType("MOTORCYCLE"), 10, "ZONE_COLOMBO_01")
	_ = courier.ToggleShift(domain.ShiftStatus("ON_SHIFT"), true)
	_ = courierRepo.Save(ctx, nil, courier)

	dispatcherID := uuid.New()
	parcelID := uuid.New()
	parcelUpdater.statusMap[parcelID] = "CREATED"

	assignUC := application.NewAssignCourierUseCase(txMgr, courierRepo, asgnRepo, parcelUpdater, outbox)
	if _, err := assignUC.Execute(ctx, application.AssignCourierCommand{
		ParcelID:   parcelID.String(),
		CourierID:  courierID.String(),
		AssignedBy: dispatcherID.String(),
	}); err != nil {
		t.Fatalf("setup assign failed: %v", err)
	}

	cancelUC := application.NewCancelAssignmentUseCase(txMgr, asgnRepo, parcelUpdater, outbox)

	t.Run("blocks deactivation when courier has PICKED_UP parcel", func(t *testing.T) {
		reader := &stubCourierActiveReader{
			items: []application.AssignedParcelDTO{
				{ID: parcelID.String(), TrackingNumber: "SD-100", Status: "PICKED_UP", CourierID: courierID.String()},
			},
		}
		uc := application.NewDeactivateCourierUseCase(reader, cancelUC)
		err := uc.Execute(ctx, courierID.String(), dispatcherID.String(), "Courier account deleted")
		if !errors.Is(err, application.ErrCourierHasInTransitParcels) {
			t.Fatalf("expected ErrCourierHasInTransitParcels, got %v", err)
		}
	})

	t.Run("auto-unassigns ASSIGNED parcels back to CREATED", func(t *testing.T) {
		reader := &stubCourierActiveReader{
			items: []application.AssignedParcelDTO{
				{ID: parcelID.String(), TrackingNumber: "SD-100", Status: "ASSIGNED", CourierID: courierID.String()},
			},
		}
		uc := application.NewDeactivateCourierUseCase(reader, cancelUC)
		if err := uc.Execute(ctx, courierID.String(), dispatcherID.String(), "Courier account deleted"); err != nil {
			t.Fatalf("expected nil, got %v", err)
		}
		st, _, _ := parcelUpdater.GetStatusWithLock(ctx, nil, parcelID)
		if st != "CREATED" {
			t.Fatalf("expected parcel status CREATED after auto-unassign, got %s", st)
		}
	})
}
