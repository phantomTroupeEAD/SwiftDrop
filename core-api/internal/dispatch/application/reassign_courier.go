package application

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/swiftdrop/core-api/internal/dispatch/domain"
)

// ReassignCourierUseCase atomically cancels an active assignment (before pickup) and assigns a new courier.
type ReassignCourierUseCase struct {
	txManager      TransactionManager
	courierRepo    CourierRepository
	assignmentRepo AssignmentRepository
	parcelUpdater  ParcelLifecycleUpdater
	outboxWriter   OutboxWriter
}

// NewReassignCourierUseCase constructs the atomic reassignment use case.
func NewReassignCourierUseCase(
	txManager TransactionManager,
	courierRepo CourierRepository,
	assignmentRepo AssignmentRepository,
	parcelUpdater ParcelLifecycleUpdater,
	outboxWriter OutboxWriter,
) *ReassignCourierUseCase {
	return &ReassignCourierUseCase{
		txManager:      txManager,
		courierRepo:    courierRepo,
		assignmentRepo: assignmentRepo,
		parcelUpdater:  parcelUpdater,
		outboxWriter:   outboxWriter,
	}
}

// Execute reassigns an ASSIGNED parcel to a different eligible courier in a single transaction.
func (uc *ReassignCourierUseCase) Execute(ctx context.Context, cmd ReassignCourierCommand) (*AssignmentResultDTO, error) {
	parcelUUID, err := uuid.Parse(strings.TrimSpace(cmd.ParcelID))
	if err != nil {
		return nil, fmt.Errorf("%w: invalid parcel_id format", ErrInvalidCommand)
	}

	newCourierUUID, err := uuid.Parse(strings.TrimSpace(cmd.NewCourierID))
	if err != nil {
		return nil, fmt.Errorf("%w: invalid courier_id format", ErrInvalidCommand)
	}

	dispatcherUUID, err := uuid.Parse(strings.TrimSpace(cmd.ReassignedBy))
	if err != nil {
		return nil, fmt.Errorf("%w: invalid reassigned_by format", ErrInvalidCommand)
	}

	reason := strings.TrimSpace(cmd.Reason)
	if reason == "" {
		return nil, fmt.Errorf("%w: reassignment reason is required", ErrInvalidCommand)
	}

	var result *AssignmentResultDTO

	err = uc.txManager.WithTransaction(ctx, func(tx *sql.Tx) error {
		currentStatus, _, err := uc.parcelUpdater.GetStatusWithLock(ctx, tx, parcelUUID)
		if err != nil {
			return fmt.Errorf("failed to load parcel status: %w", err)
		}
		if currentStatus != "ASSIGNED" {
			return fmt.Errorf("%w: cannot reassign parcel in status %s", ErrInvalidParcelStatusForAssignment, currentStatus)
		}

		currentAsgn, err := uc.assignmentRepo.GetActiveByParcelID(ctx, tx, parcelUUID)
		if err != nil {
			return fmt.Errorf("failed to fetch active assignment: %w", err)
		}
		if currentAsgn == nil {
			return ErrAssignmentNotFound
		}
		if currentAsgn.CourierID == newCourierUUID {
			return fmt.Errorf("%w: parcel is already assigned to this courier", ErrInvalidCommand)
		}

		newCourier, err := uc.courierRepo.GetByIDWithLock(ctx, tx, newCourierUUID)
		if err != nil {
			return fmt.Errorf("failed to load target courier: %w", err)
		}
		if newCourier == nil {
			return ErrCourierNotFound
		}

		activeCount, err := uc.assignmentRepo.CountActiveByCourierID(ctx, tx, newCourierUUID)
		if err != nil {
			return fmt.Errorf("failed to count target courier workload: %w", err)
		}
		if err := newCourier.CanAcceptAssignment(activeCount); err != nil {
			return err
		}

		if err := currentAsgn.Cancel(reason); err != nil {
			return err
		}
		if err := uc.assignmentRepo.Update(ctx, tx, currentAsgn); err != nil {
			return fmt.Errorf("failed to cancel previous assignment: %w", err)
		}

		newAsgn := domain.NewCourierAssignment(parcelUUID, newCourierUUID, dispatcherUUID, reason)
		if err := uc.assignmentRepo.Create(ctx, tx, newAsgn); err != nil {
			return fmt.Errorf("failed to create new assignment: %w", err)
		}

		if err := uc.parcelUpdater.TransitionStatus(
			ctx,
			tx,
			parcelUUID,
			"ASSIGNED",
			"CREATED",
			dispatcherUUID,
			"DISPATCHER",
			fmt.Sprintf("Reassigned from previous courier: %s", reason),
		); err != nil {
			return fmt.Errorf("failed to revert parcel status during reassign: %w", err)
		}

		if err := uc.parcelUpdater.TransitionStatus(
			ctx,
			tx,
			parcelUUID,
			"CREATED",
			"ASSIGNED",
			dispatcherUUID,
			"DISPATCHER",
			fmt.Sprintf("Reassigned to courier %s", newCourier.EmployeeCode),
		); err != nil {
			return fmt.Errorf("failed to assign parcel during reassign: %w", err)
		}

		if uc.outboxWriter != nil {
			eventPayload := map[string]any{
				"previous_assignment_id": currentAsgn.ID.String(),
				"previous_courier_id":    currentAsgn.CourierID.String(),
				"assignment_id":          newAsgn.ID.String(),
				"parcel_id":              newAsgn.ParcelID.String(),
				"courier_id":             newAsgn.CourierID.String(),
				"reassigned_by":          dispatcherUUID.String(),
				"reason":                 reason,
				"assigned_at":            newAsgn.AssignedAt.Format(time.RFC3339),
			}
			if mID, _ := uc.parcelUpdater.GetMerchantID(ctx, tx, parcelUUID); mID != nil {
				eventPayload["merchant_id"] = *mID
			}
			if err := uc.outboxWriter.Write(ctx, tx, "PARCEL", parcelUUID, 1, "parcel.reassigned.v1", eventPayload, ""); err != nil {
				return fmt.Errorf("failed to write outbox event: %w", err)
			}
		}

		result = &AssignmentResultDTO{
			AssignmentID: newAsgn.ID.String(),
			ParcelID:     newAsgn.ParcelID.String(),
			CourierID:    newAsgn.CourierID.String(),
			AssignedAt:   newAsgn.AssignedAt,
			AssignedBy:   newAsgn.AssignedBy.String(),
			Status:       string(newAsgn.Status),
		}
		return nil
	})

	if err != nil {
		return nil, err
	}
	return result, nil
}
