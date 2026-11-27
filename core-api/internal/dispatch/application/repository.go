package application

import (
	"context"
	"database/sql"
	"time"

	"github.com/google/uuid"
	"github.com/swiftdrop/core-api/internal/dispatch/domain"
)

// CourierRepository governs persistence operations for Courier operational profiles.
type CourierRepository interface {
	GetByID(ctx context.Context, userID uuid.UUID) (*domain.Courier, error)
	GetByIDWithLock(ctx context.Context, tx *sql.Tx, userID uuid.UUID) (*domain.Courier, error)
	Save(ctx context.Context, tx *sql.Tx, courier *domain.Courier) error
	List(ctx context.Context, zoneID string, status *domain.ShiftStatus, vehicleType *domain.VehicleType) ([]*domain.Courier, error)
}

// CourierCandidateReader queries unprovisioned courier candidate accounts.
type CourierCandidateReader interface {
	ListCandidates(ctx context.Context) ([]CourierCandidateDTO, error)
}

// EmployeeCodeGenerator produces unique sequential company employee codes (e.g., CR-1001).
type EmployeeCodeGenerator interface {
	NextEmployeeCode(ctx context.Context) (string, error)
}

// CourierCandidateDTO represents an identity user holding the COURIER role eligible for fleet registration.
type CourierCandidateDTO struct {
	UserID      string `json:"user_id"`
	DisplayName string `json:"display_name"`
	Email       string `json:"email"`
	Phone       string `json:"phone"`
}

// AssignmentRepository governs persistence operations for CourierAssignment aggregates.
type AssignmentRepository interface {
	Create(ctx context.Context, tx *sql.Tx, asgn *domain.CourierAssignment) error
	GetActiveByParcelID(ctx context.Context, tx *sql.Tx, parcelID uuid.UUID) (*domain.CourierAssignment, error)
	GetActiveByParcelIDReadOnly(ctx context.Context, parcelID uuid.UUID) (*domain.CourierAssignment, error)
	CountActiveByCourierID(ctx context.Context, tx *sql.Tx, courierID uuid.UUID) (int, error)
	Update(ctx context.Context, tx *sql.Tx, asgn *domain.CourierAssignment) error
}

// UnassignedParcelDTO represents an eligible parcel waiting for dispatch on the Dispatcher Board.
type UnassignedParcelDTO struct {
	ID             string    `json:"id"`
	TrackingNumber string    `json:"tracking_number"`
	WeightKg       float64   `json:"weight_kg"`
	RecipientCity  string    `json:"recipient_city"`
	Status         string    `json:"status"`
	CreatedAt      time.Time `json:"created_at"`
}

// CourierLoadDTO represents active workload and capacity metrics for a courier on the Dispatcher Board.
type CourierLoadDTO struct {
	CourierID         string             `json:"courier_id"`
	Name              string             `json:"name"`
	EmployeeCode      string             `json:"employee_code"`
	CurrentZoneID     string             `json:"current_zone_id"`
	ActiveAssignments int                `json:"active_assignments"`
	MaxCapacity       int                `json:"max_capacity"`
	Status            domain.ShiftStatus `json:"status"`
	VehicleType       domain.VehicleType `json:"vehicle_type"`
}

// DispatchBoardReader provides optimized, read-only queries for the Dispatcher Board.
type DispatchBoardReader interface {
	GetUnassignedParcels(ctx context.Context, zoneID string) ([]UnassignedParcelDTO, error)
	GetCourierLoads(ctx context.Context, zoneID string) ([]CourierLoadDTO, error)
}

// AssignedParcelDTO represents an active courier assignment on the Dispatcher Board.
type AssignedParcelDTO struct {
	ID             string    `json:"id"`
	TrackingNumber string    `json:"tracking_number"`
	WeightKg       float64   `json:"weight_kg"`
	RecipientCity  string    `json:"recipient_city"`
	Status         string    `json:"status"`
	CourierID      string    `json:"courier_id"`
	CourierName    string    `json:"courier_name"`
	EmployeeCode   string    `json:"employee_code"`
	AssignedAt     time.Time `json:"assigned_at"`
}

// CourierParcelItemDTO represents a parcel assigned to or handled by a specific courier.
type CourierParcelItemDTO struct {
	ParcelID         string     `json:"parcel_id"`
	TrackingNumber   string     `json:"tracking_number"`
	ParcelStatus     string     `json:"parcel_status"`
	AssignmentStatus string     `json:"assignment_status"`
	Category         string     `json:"category"`
	RecipientName    string     `json:"recipient_name"`
	RecipientCity    string     `json:"recipient_city"`
	WeightKg         float64    `json:"weight_kg"`
	AssignedAt       time.Time  `json:"assigned_at"`
	EndedAt          *time.Time `json:"ended_at,omitempty"`
	Notes            string     `json:"notes,omitempty"`
}

// CourierParcelsSummaryDTO holds per-category parcel counts for a courier.
type CourierParcelsSummaryDTO struct {
	Assigned   int `json:"assigned"`
	Delivering int `json:"delivering"`
	Delivered  int `json:"delivered"`
	Cancelled  int `json:"cancelled"`
	Total      int `json:"total"`
}

// CourierParcelsPageDTO combines courier metadata, summary counts, and paginated parcels.
type CourierParcelsPageDTO struct {
	Courier    CourierLoadDTO           `json:"courier"`
	Summary    CourierParcelsSummaryDTO `json:"summary"`
	Items      []CourierParcelItemDTO   `json:"items"`
	Page       int                      `json:"page"`
	PerPage    int                      `json:"per_page"`
	TotalItems int                      `json:"total_items"`
}

// CourierParcelsReader queries all packages (assigned, delivering, delivered, cancelled) for a courier.
type CourierParcelsReader interface {
	ListCourierParcels(ctx context.Context, courierID uuid.UUID, category, query string, page, perPage int) (*CourierParcelsPageDTO, error)
}

// CourierActiveAssignmentsReader lists active parcel assignments for a specific courier.
type CourierActiveAssignmentsReader interface {
	ListActiveByCourier(ctx context.Context, courierID uuid.UUID) ([]AssignedParcelDTO, error)
}

// ParcelParticipantDTO represents a person involved in a parcel's lifecycle.
type ParcelParticipantDTO struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email,omitempty"`
	Phone string `json:"phone,omitempty"`
	Role  string `json:"role,omitempty"`
}

// ParcelCourierParticipantDTO represents the assigned courier for a parcel.
type ParcelCourierParticipantDTO struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	EmployeeCode string `json:"employee_code"`
	Phone        string `json:"phone,omitempty"`
	VehicleType  string `json:"vehicle_type,omitempty"`
}

// ParcelParticipantsDTO holds all involved people for a parcel's journey view.
type ParcelParticipantsDTO struct {
	ParcelID     string                       `json:"parcel_id"`
	Sender       *ParcelParticipantDTO        `json:"sender,omitempty"`
	MerchantName string                       `json:"merchant_name,omitempty"`
	Courier      *ParcelCourierParticipantDTO `json:"courier,omitempty"`
	AssignedBy   *ParcelParticipantDTO        `json:"assigned_by,omitempty"`
	AssignedAt   *time.Time                   `json:"assigned_at,omitempty"`
	ActorNames   map[string]string            `json:"actor_names"`
}

// ParcelParticipantsReader queries involved people for a parcel.
type ParcelParticipantsReader interface {
	GetParcelParticipants(ctx context.Context, parcelID uuid.UUID) (*ParcelParticipantsDTO, error)
}

// AssignedParcelsReader provides queries for currently assigned parcels on the Dispatcher Board.
type AssignedParcelsReader interface {
	GetAssignedParcels(ctx context.Context, zoneID string) ([]AssignedParcelDTO, error)
}
