package application

import (
	"context"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/swiftdrop/core-api/internal/dispatch/domain"
)

// CourierAccountCreator creates a new COURIER-role identity account via an intra-monolith port.
type CourierAccountCreator interface {
	CreateCourierAccount(ctx context.Context, actorID, actorRole, email, password, displayName, phone string) (userID string, err error)
}

// OnboardCourierCommand combines identity account creation with fleet profile registration.
type OnboardCourierCommand struct {
	ActorID       string
	ActorRole     string
	Email         string
	Password      string
	DisplayName   string
	Phone         string
	EmployeeCode  string
	VehicleType   domain.VehicleType
	MaxCapacity   int
	CurrentZoneID string
}

// OnboardCourierResult contains the created user and courier fleet profile.
type OnboardCourierResult struct {
	UserID      string
	Email       string
	DisplayName string
	Phone       string
	Courier     *domain.Courier
}

// OnboardCourierUseCase creates a COURIER user account and its fleet profile in one workflow.
type OnboardCourierUseCase struct {
	accountCreator CourierAccountCreator
	registerUC     *RegisterCourierUseCase
}

// NewOnboardCourierUseCase constructs the onboarding use case.
func NewOnboardCourierUseCase(accountCreator CourierAccountCreator, registerUC *RegisterCourierUseCase) *OnboardCourierUseCase {
	return &OnboardCourierUseCase{
		accountCreator: accountCreator,
		registerUC:     registerUC,
	}
}

// Execute validates fleet invariants first, creates the COURIER user account, then registers the fleet profile.
func (uc *OnboardCourierUseCase) Execute(ctx context.Context, cmd OnboardCourierCommand) (*OnboardCourierResult, error) {
	if uc.accountCreator == nil || uc.registerUC == nil {
		return nil, fmt.Errorf("courier onboarding is not configured")
	}

	// Validate fleet fields before creating the identity user so invalid fleet input never leaves an orphan user.
	previewCode := strings.TrimSpace(cmd.EmployeeCode)
	if previewCode == "" {
		previewCode = "CR-PENDING"
	}
	if _, err := domain.NewCourier(
		uuid.New(),
		previewCode,
		cmd.VehicleType,
		cmd.MaxCapacity,
		strings.TrimSpace(cmd.CurrentZoneID),
	); err != nil {
		return nil, err
	}

	userID, err := uc.accountCreator.CreateCourierAccount(
		ctx,
		cmd.ActorID,
		cmd.ActorRole,
		cmd.Email,
		cmd.Password,
		cmd.DisplayName,
		cmd.Phone,
	)
	if err != nil {
		return nil, err
	}

	courier, err := uc.registerUC.Execute(ctx, RegisterCourierCommand{
		UserID:        userID,
		EmployeeCode:  strings.TrimSpace(cmd.EmployeeCode),
		VehicleType:   cmd.VehicleType,
		MaxCapacity:   cmd.MaxCapacity,
		CurrentZoneID: strings.TrimSpace(cmd.CurrentZoneID),
	})
	if err != nil {
		return nil, err
	}

	return &OnboardCourierResult{
		UserID:      userID,
		Email:       strings.TrimSpace(cmd.Email),
		DisplayName: strings.TrimSpace(cmd.DisplayName),
		Phone:       strings.TrimSpace(cmd.Phone),
		Courier:     courier,
	}, nil
}
