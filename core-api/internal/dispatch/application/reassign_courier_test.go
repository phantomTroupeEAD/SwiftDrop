package application_test

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/swiftdrop/core-api/internal/dispatch/application"
	"github.com/swiftdrop/core-api/internal/dispatch/domain"
)

func TestReassignCourierUseCase(t *testing.T) {
	ctx := context.Background()
	txMgr := &MockTransactionManager{}
	courierRepo := NewMockCourierRepository()
	asgnRepo := NewMockAssignmentRepository()
	parcelUpdater := NewMockParcelLifecycleUpdater()
	outbox := &MockOutboxWriter{}

	courier1ID := uuid.New()
	courier1, _ := domain.NewCourier(courier1ID, "CR-101", domain.VehicleType("MOTORCYCLE"), 10, "ZONE_COLOMBO_01")
	_ = courier1.ToggleShift(domain.ShiftStatus("ON_SHIFT"), true)
	_ = courierRepo.Save(ctx, nil, courier1)

	courier2ID := uuid.New()
	courier2, _ := domain.NewCourier(courier2ID, "CR-102", domain.VehicleType("VAN"), 10, "ZONE_COLOMBO_01")
	_ = courier2.ToggleShift(domain.ShiftStatus("ON_SHIFT"), true)
	_ = courierRepo.Save(ctx, nil, courier2)

	offShiftID := uuid.New()
	offShift, _ := domain.NewCourier(offShiftID, "CR-103", domain.VehicleType("VAN"), 10, "ZONE_COLOMBO_01")
	_ = courierRepo.Save(ctx, nil, offShift)

	dispatcherID := uuid.New()
	parcelID := uuid.New()
	parcelUpdater.statusMap[parcelID] = "CREATED"

	assignUC := application.NewAssignCourierUseCase(txMgr, courierRepo, asgnRepo, parcelUpdater, outbox)
	_, err := assignUC.Execute(ctx, application.AssignCourierCommand{
		ParcelID:   parcelID.String(),
		CourierID:  courier1ID.String(),
		AssignedBy: dispatcherID.String(),
		Notes:      "Initial assignment",
	})
	if err != nil {
		t.Fatalf("setup assign failed: %v", err)
	}

	reassignUC := application.NewReassignCourierUseCase(txMgr, courierRepo, asgnRepo, parcelUpdater, outbox)

	t.Run("rejects reassign to off-shift courier without changing active assignment", func(t *testing.T) {
		_, err := reassignUC.Execute(ctx, application.ReassignCourierCommand{
			ParcelID:     parcelID.String(),
			NewCourierID: offShiftID.String(),
			ReassignedBy: dispatcherID.String(),
			Reason:       "Driver shift ended",
		})
		if !errors.Is(err, domain.ErrCourierNotOnShift) {
			t.Fatalf("expected ErrCourierNotOnShift, got %v", err)
		}
		active, _ := asgnRepo.GetActiveByParcelID(ctx, nil, parcelID)
		if active == nil || active.CourierID != courier1ID {
			t.Fatalf("expected courier1 to remain assigned, got %+v", active)
		}
	})

	t.Run("reassigns ASSIGNED parcel atomically to new on-shift courier", func(t *testing.T) {
		res, err := reassignUC.Execute(ctx, application.ReassignCourierCommand{
			ParcelID:     parcelID.String(),
			NewCourierID: courier2ID.String(),
			ReassignedBy: dispatcherID.String(),
			Reason:       "Courier 1 vehicle breakdown",
		})
		if err != nil {
			t.Fatalf("reassign failed: %v", err)
		}
		if res.CourierID != courier2ID.String() {
			t.Fatalf("expected courier2 %s, got %s", courier2ID, res.CourierID)
		}
		active, _ := asgnRepo.GetActiveByParcelID(ctx, nil, parcelID)
		if active == nil || active.CourierID != courier2ID {
			t.Fatalf("expected active assignment for courier2, got %+v", active)
		}
	})

	t.Run("rejects reassign once parcel is PICKED_UP", func(t *testing.T) {
		parcelUpdater.statusMap[parcelID] = "PICKED_UP"
		_, err := reassignUC.Execute(ctx, application.ReassignCourierCommand{
			ParcelID:     parcelID.String(),
			NewCourierID: courier1ID.String(),
			ReassignedBy: dispatcherID.String(),
			Reason:       "Too late",
		})
		if !errors.Is(err, application.ErrInvalidParcelStatusForAssignment) {
			t.Fatalf("expected ErrInvalidParcelStatusForAssignment, got %v", err)
		}
	})
}
