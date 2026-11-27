package transport

import (
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/swiftdrop/core-api/internal/platform/httpx"
)

// RegisterCourierRequest represents the JSON payload to onboard a courier into the operational fleet.
type RegisterCourierRequest struct {
	UserID        string `json:"user_id"`
	EmployeeCode  string `json:"employee_code"`
	VehicleType   string `json:"vehicle_type"`
	MaxCapacity   int    `json:"max_capacity"`
	CurrentZoneID string `json:"current_zone_id"`
}

// Validate checks request invariants.
func (r *RegisterCourierRequest) Validate() []httpx.ErrorDetail {
	var details []httpx.ErrorDetail
	if _, err := uuid.Parse(strings.TrimSpace(r.UserID)); err != nil {
		details = append(details, httpx.ErrorDetail{Field: "user_id", Issue: "Must be a valid UUID"})
	}
	if len(strings.TrimSpace(r.EmployeeCode)) > 20 {
		details = append(details, httpx.ErrorDetail{Field: "employee_code", Issue: "Employee code must be at most 20 characters"})
	}
	if strings.TrimSpace(r.VehicleType) == "" {
		details = append(details, httpx.ErrorDetail{Field: "vehicle_type", Issue: "Vehicle type is required (MOTORCYCLE, VAN, TRUCK)"})
	}
	if r.MaxCapacity < 0 || r.MaxCapacity > 200 {
		details = append(details, httpx.ErrorDetail{Field: "max_capacity", Issue: "Max capacity must be between 1 and 200 (or 0 for vehicle default)"})
	}
	return details
}

// OnboardCourierRequest represents the JSON payload to create a COURIER user and fleet profile in one step.
type OnboardCourierRequest struct {
	Email         string `json:"email"`
	Password      string `json:"password"`
	DisplayName   string `json:"display_name"`
	Phone         string `json:"phone,omitempty"`
	EmployeeCode  string `json:"employee_code"`
	VehicleType   string `json:"vehicle_type"`
	MaxCapacity   int    `json:"max_capacity"`
	CurrentZoneID string `json:"current_zone_id"`
}

// Validate checks request invariants for onboarding a new courier.
func (r *OnboardCourierRequest) Validate() []httpx.ErrorDetail {
	var details []httpx.ErrorDetail
	if strings.TrimSpace(r.Email) == "" {
		details = append(details, httpx.ErrorDetail{Field: "email", Issue: "Email is required"})
	}
	if strings.TrimSpace(r.Password) == "" {
		details = append(details, httpx.ErrorDetail{Field: "password", Issue: "Password is required"})
	}
	if strings.TrimSpace(r.DisplayName) == "" {
		details = append(details, httpx.ErrorDetail{Field: "display_name", Issue: "Display name is required"})
	}
	if len(strings.TrimSpace(r.EmployeeCode)) > 20 {
		details = append(details, httpx.ErrorDetail{Field: "employee_code", Issue: "Employee code must be at most 20 characters"})
	}
	if strings.TrimSpace(r.VehicleType) == "" {
		details = append(details, httpx.ErrorDetail{Field: "vehicle_type", Issue: "Vehicle type is required (MOTORCYCLE, VAN, TRUCK)"})
	}
	if r.MaxCapacity < 0 || r.MaxCapacity > 200 {
		details = append(details, httpx.ErrorDetail{Field: "max_capacity", Issue: "Max capacity must be between 1 and 200 (or 0 for vehicle default)"})
	}
	return details
}

// AssignParcelRequest represents the JSON payload to assign a parcel to a courier.
type AssignParcelRequest struct {
	ParcelID  string `json:"parcel_id"`
	CourierID string `json:"courier_id"`
	Notes     string `json:"notes"`
}

// Validate checks assign parcel request fields.
func (r *AssignParcelRequest) Validate() []httpx.ErrorDetail {
	var details []httpx.ErrorDetail
	if _, err := uuid.Parse(strings.TrimSpace(r.ParcelID)); err != nil {
		details = append(details, httpx.ErrorDetail{Field: "parcel_id", Issue: "Must be a valid parcel UUID"})
	}
	if _, err := uuid.Parse(strings.TrimSpace(r.CourierID)); err != nil {
		details = append(details, httpx.ErrorDetail{Field: "courier_id", Issue: "Must be a valid courier UUID"})
	}
	return details
}

// CancelAssignmentRequest represents the JSON payload to cancel an active assignment.
type CancelAssignmentRequest struct {
	Reason             string `json:"reason"`
	CancellationReason string `json:"cancellation_reason,omitempty"`
}

// ReassignCourierRequest represents the JSON payload to reassign an ASSIGNED parcel to another courier.
type ReassignCourierRequest struct {
	CourierID string `json:"courier_id"`
	Reason    string `json:"reason"`
}

// Validate checks reassign request fields.
func (r *ReassignCourierRequest) Validate() []httpx.ErrorDetail {
	var details []httpx.ErrorDetail
	if _, err := uuid.Parse(strings.TrimSpace(r.CourierID)); err != nil {
		details = append(details, httpx.ErrorDetail{Field: "courier_id", Issue: "Must be a valid courier UUID"})
	}
	if strings.TrimSpace(r.Reason) == "" {
		details = append(details, httpx.ErrorDetail{Field: "reason", Issue: "Reassignment reason is required"})
	}
	return details
}

// Validate checks cancel assignment request fields.
func (r *CancelAssignmentRequest) Validate() error {
	if strings.TrimSpace(r.Reason) == "" && strings.TrimSpace(r.CancellationReason) != "" {
		r.Reason = strings.TrimSpace(r.CancellationReason)
	}
	if strings.TrimSpace(r.Reason) == "" {
		return errors.New("cancellation reason is required")
	}
	return nil
}

// RescheduleParcelRequest represents the JSON payload for dispatcher-supervised reattempts.
type RescheduleParcelRequest struct {
	CourierID string `json:"courier_id"`
	Notes     string `json:"notes"`
}

// Validate checks reschedule request fields.
func (r *RescheduleParcelRequest) Validate() []httpx.ErrorDetail {
	var details []httpx.ErrorDetail
	if _, err := uuid.Parse(strings.TrimSpace(r.CourierID)); err != nil {
		details = append(details, httpx.ErrorDetail{Field: "courier_id", Issue: "Must be a valid courier UUID"})
	}
	return details
}

// ToggleShiftRequest represents the JSON payload to update a courier's shift state.
type ToggleShiftRequest struct {
	TargetStatus string `json:"target_status"`
	CourierID    string `json:"courier_id,omitempty"`
}

// Validate checks toggle shift request fields.
func (r *ToggleShiftRequest) Validate() []httpx.ErrorDetail {
	var details []httpx.ErrorDetail
	if strings.TrimSpace(r.TargetStatus) == "" {
		details = append(details, httpx.ErrorDetail{Field: "target_status", Issue: "Target shift status is required"})
	}
	return details
}
