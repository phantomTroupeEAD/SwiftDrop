package transport

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/swiftdrop/core-api/internal/dispatch/application"
	"github.com/swiftdrop/core-api/internal/dispatch/domain"
	identityTransport "github.com/swiftdrop/core-api/internal/identity/transport"
	"github.com/swiftdrop/core-api/internal/platform/httpx"
)

// DispatchHandler handles HTTP requests for fleet management and parcel dispatch operations.
type DispatchHandler struct {
	registerCourierUC  *application.RegisterCourierUseCase
	listCouriersQ      *application.ListCouriersQueryHandler
	dispatchBoardQ     *application.GetDispatchBoardQueryHandler
	assignCourierUC    *application.AssignCourierUseCase
	cancelAssignmentUC *application.CancelAssignmentUseCase
	rescheduleParcelUC *application.RescheduleParcelUseCase
	courierCandidatesQ *application.GetCourierCandidatesQueryHandler
	onboardCourierUC   *application.OnboardCourierUseCase
	reassignCourierUC  *application.ReassignCourierUseCase
	courierParcelsQ    *application.GetCourierParcelsQueryHandler
	parcelParticQ      *application.GetParcelParticipantsQueryHandler
}

// NewDispatchHandler constructs a DispatchHandler instance with all required use cases.
func NewDispatchHandler(
	registerCourierUC *application.RegisterCourierUseCase,
	listCouriersQ *application.ListCouriersQueryHandler,
	dispatchBoardQ *application.GetDispatchBoardQueryHandler,
	assignCourierUC *application.AssignCourierUseCase,
	cancelAssignmentUC *application.CancelAssignmentUseCase,
	rescheduleParcelUC *application.RescheduleParcelUseCase,
) *DispatchHandler {
	return &DispatchHandler{
		registerCourierUC:  registerCourierUC,
		listCouriersQ:      listCouriersQ,
		dispatchBoardQ:     dispatchBoardQ,
		assignCourierUC:    assignCourierUC,
		cancelAssignmentUC: cancelAssignmentUC,
		rescheduleParcelUC: rescheduleParcelUC,
	}
}

// WithCandidatesQuery sets the courier candidates query handler.
func (h *DispatchHandler) WithCandidatesQuery(q *application.GetCourierCandidatesQueryHandler) *DispatchHandler {
	h.courierCandidatesQ = q
	return h
}

// WithOnboardCourier sets the one-step courier onboarding use case.
func (h *DispatchHandler) WithOnboardCourier(uc *application.OnboardCourierUseCase) *DispatchHandler {
	h.onboardCourierUC = uc
	return h
}

// WithReassignCourier sets the atomic courier reassignment use case.
func (h *DispatchHandler) WithReassignCourier(uc *application.ReassignCourierUseCase) *DispatchHandler {
	h.reassignCourierUC = uc
	return h
}

// WithCourierParcelsQuery sets the courier parcels query handler.
func (h *DispatchHandler) WithCourierParcelsQuery(q *application.GetCourierParcelsQueryHandler) *DispatchHandler {
	h.courierParcelsQ = q
	return h
}

// WithParcelParticipantsQuery sets the parcel participants query handler.
func (h *DispatchHandler) WithParcelParticipantsQuery(q *application.GetParcelParticipantsQueryHandler) *DispatchHandler {
	h.parcelParticQ = q
	return h
}

// GetCourierCandidates handles GET /api/v1/dispatch/couriers/candidates
func (h *DispatchHandler) GetCourierCandidates(w http.ResponseWriter, r *http.Request) {
	if h.courierCandidatesQ == nil {
		_ = httpx.WriteData(w, http.StatusOK, []application.CourierCandidateDTO{})
		return
	}

	candidates, err := h.courierCandidatesQ.Execute(r.Context())
	if err != nil {
		MapError(w, r, err)
		return
	}

	_ = httpx.WriteData(w, http.StatusOK, candidates)
}

// RegisterCourier handles POST /api/v1/dispatch/couriers
func (h *DispatchHandler) RegisterCourier(w http.ResponseWriter, r *http.Request) {
	var req RegisterCourierRequest
	if err := httpx.DecodeJSON(w, r, &req, 1024*64); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "INVALID_REQUEST_BODY", "Malformed or invalid JSON body")
		return
	}

	if details := req.Validate(); len(details) > 0 {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "VALIDATION_FAILED", "Validation failed for courier profile", details...)
		return
	}

	cmd := application.RegisterCourierCommand{
		UserID:        req.UserID,
		EmployeeCode:  req.EmployeeCode,
		VehicleType:   domain.VehicleType(req.VehicleType),
		MaxCapacity:   req.MaxCapacity,
		CurrentZoneID: req.CurrentZoneID,
	}

	courier, err := h.registerCourierUC.Execute(r.Context(), cmd)
	if err != nil {
		MapError(w, r, err)
		return
	}

	resp := CourierProfileResponse{
		UserID:        courier.UserID.String(),
		EmployeeCode:  courier.EmployeeCode,
		VehicleType:   courier.Vehicle.String(),
		MaxCapacity:   courier.MaxCapacity,
		Status:        courier.Status.String(),
		CurrentZoneID: courier.CurrentZoneID,
		IsActive:      courier.IsActive,
		CreatedAt:     courier.CreatedAt,
	}

	_ = httpx.WriteData(w, http.StatusCreated, resp)
}

// OnboardCourier godoc
// @Summary      Onboard new courier
// @Description  Creates a COURIER user account and registers their fleet profile in one step. Requires DISPATCHER or ADMIN role.
// @Tags         dispatch
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body OnboardCourierRequest true "Courier account and fleet payload"
// @Success      201 {object} CourierProfileResponse
// @Failure      400 {object} httpx.ErrorEnvelope "Invalid email, phone, password, or zone"
// @Failure      403 {object} httpx.ErrorEnvelope "Forbidden"
// @Failure      409 {object} httpx.ErrorEnvelope "Email or employee code already exists"
// @Failure      422 {object} httpx.ErrorEnvelope "Validation failed"
// @Router       /api/v1/dispatch/couriers/onboard [post]
func (h *DispatchHandler) OnboardCourier(w http.ResponseWriter, r *http.Request) {
	if h.onboardCourierUC == nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "ONBOARDING_UNAVAILABLE", "Courier onboarding is not configured")
		return
	}

	principal, ok := identityTransport.GetPrincipal(r.Context())
	if !ok || principal == nil {
		httpx.WriteError(w, r, http.StatusUnauthorized, "AUTH_UNAUTHORIZED", "Authentication required")
		return
	}

	var req OnboardCourierRequest
	if err := httpx.DecodeJSON(w, r, &req, 1024*64); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "INVALID_REQUEST_BODY", "Malformed or invalid JSON body")
		return
	}

	if details := req.Validate(); len(details) > 0 {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "VALIDATION_FAILED", "Validation failed for courier onboarding", details...)
		return
	}

	res, err := h.onboardCourierUC.Execute(r.Context(), application.OnboardCourierCommand{
		ActorID:       principal.UserID,
		ActorRole:     string(principal.Role),
		Email:         req.Email,
		Password:      req.Password,
		DisplayName:   req.DisplayName,
		Phone:         req.Phone,
		EmployeeCode:  req.EmployeeCode,
		VehicleType:   domain.VehicleType(req.VehicleType),
		MaxCapacity:   req.MaxCapacity,
		CurrentZoneID: req.CurrentZoneID,
	})
	if err != nil {
		MapError(w, r, err)
		return
	}

	resp := CourierProfileResponse{
		UserID:        res.Courier.UserID.String(),
		EmployeeCode:  res.Courier.EmployeeCode,
		VehicleType:   res.Courier.Vehicle.String(),
		MaxCapacity:   res.Courier.MaxCapacity,
		Status:        res.Courier.Status.String(),
		CurrentZoneID: res.Courier.CurrentZoneID,
		IsActive:      res.Courier.IsActive,
		CreatedAt:     res.Courier.CreatedAt,
	}

	_ = httpx.WriteData(w, http.StatusCreated, resp)
}

// ListCouriers handles GET /api/v1/dispatch/couriers?zone_id=...
func (h *DispatchHandler) ListCouriers(w http.ResponseWriter, r *http.Request) {
	zoneID := strings.TrimSpace(r.URL.Query().Get("zone_id"))

	if h.dispatchBoardQ != nil {
		board, err := h.dispatchBoardQ.Execute(r.Context(), zoneID)
		if err == nil && board != nil {
			resp := make([]CourierListItemResponse, len(board.ActiveCouriers))
			for i, c := range board.ActiveCouriers {
				resp[i] = CourierListItemResponse{
					UserID:            c.CourierID,
					CourierID:         c.CourierID,
					CourierName:       c.Name,
					Name:              c.Name,
					EmployeeCode:      c.EmployeeCode,
					CurrentZoneID:     c.CurrentZoneID,
					ActiveCount:       c.ActiveAssignments,
					ActiveAssignments: c.ActiveAssignments,
					MaxCapacity:       c.MaxCapacity,
					Status:            string(c.Status),
					VehicleType:       string(c.VehicleType),
				}
			}
			_ = httpx.WriteData(w, http.StatusOK, resp)
			return
		}
	}

	loads, err := h.listCouriersQ.Execute(r.Context(), zoneID, nil, nil)
	if err != nil {
		MapError(w, r, err)
		return
	}

	resp := make([]CourierListItemResponse, len(loads))
	for i, c := range loads {
		resp[i] = CourierListItemResponse{
			UserID:            c.UserID.String(),
			CourierID:         c.UserID.String(),
			CourierName:       c.EmployeeCode,
			Name:              c.EmployeeCode,
			EmployeeCode:      c.EmployeeCode,
			CurrentZoneID:     c.CurrentZoneID,
			ActiveCount:       0,
			ActiveAssignments: 0,
			MaxCapacity:       c.MaxCapacity,
			Status:            string(c.Status),
			VehicleType:       string(c.Vehicle),
		}
	}

	_ = httpx.WriteData(w, http.StatusOK, resp)
}

// GetDispatchBoard handles GET /api/v1/dispatch/board?zone_id=...
func (h *DispatchHandler) GetDispatchBoard(w http.ResponseWriter, r *http.Request) {
	zoneID := strings.TrimSpace(r.URL.Query().Get("zone_id"))

	board, err := h.dispatchBoardQ.Execute(r.Context(), zoneID)
	if err != nil {
		MapError(w, r, err)
		return
	}

	resp := DispatchBoardResponse{
		ZoneID:            board.ZoneID,
		UnassignedParcels: board.UnassignedParcels,
		AssignedParcels:   board.AssignedParcels,
		CourierLoads:      board.ActiveCouriers,
	}

	_ = httpx.WriteData(w, http.StatusOK, resp)
}

// GetCourierParcels handles GET /api/v1/dispatch/couriers/{id}/parcels
func (h *DispatchHandler) GetCourierParcels(w http.ResponseWriter, r *http.Request) {
	if h.courierParcelsQ == nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "COURIER_PARCELS_UNAVAILABLE", "Courier parcels lookup is not configured")
		return
	}

	courierID := strings.TrimSpace(r.PathValue("id"))
	category := r.URL.Query().Get("category")
	query := r.URL.Query().Get("q")
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	perPage, _ := strconv.Atoi(r.URL.Query().Get("per_page"))

	result, err := h.courierParcelsQ.Execute(r.Context(), courierID, category, query, page, perPage)
	if err != nil {
		MapError(w, r, err)
		return
	}

	_ = httpx.WriteData(w, http.StatusOK, result)
}

// GetParcelParticipants handles GET /api/v1/dispatch/parcels/{id}/participants
func (h *DispatchHandler) GetParcelParticipants(w http.ResponseWriter, r *http.Request) {
	if h.parcelParticQ == nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "PARTICIPANTS_UNAVAILABLE", "Parcel participants lookup is not configured")
		return
	}

	parcelID := strings.TrimSpace(r.PathValue("id"))
	result, err := h.parcelParticQ.Execute(r.Context(), parcelID)
	if err != nil {
		MapError(w, r, err)
		return
	}

	_ = httpx.WriteData(w, http.StatusOK, result)
}

// AssignCourier handles POST /api/v1/dispatch/assignments
func (h *DispatchHandler) AssignCourier(w http.ResponseWriter, r *http.Request) {
	var req AssignParcelRequest
	if err := httpx.DecodeJSON(w, r, &req, 1024*64); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "INVALID_REQUEST_BODY", "Malformed or invalid JSON body")
		return
	}

	if details := req.Validate(); len(details) > 0 {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "VALIDATION_FAILED", "Validation failed for assignment request", details...)
		return
	}

	actorID := identityTransport.GetUserID(r.Context())

	cmd := application.AssignCourierCommand{
		ParcelID:   req.ParcelID,
		CourierID:  req.CourierID,
		AssignedBy: actorID,
		Notes:      req.Notes,
	}

	dto, err := h.assignCourierUC.Execute(r.Context(), cmd)
	if err != nil {
		MapError(w, r, err)
		return
	}

	resp := AssignmentResponse{
		AssignmentID: dto.AssignmentID,
		ParcelID:     dto.ParcelID,
		CourierID:    dto.CourierID,
		AssignedBy:   dto.AssignedBy,
		Status:       dto.Status,
		AssignedAt:   dto.AssignedAt,
	}

	_ = httpx.WriteData(w, http.StatusCreated, resp)
}

// CancelAssignment handles POST /api/v1/dispatch/assignments/{id}/cancel
func (h *DispatchHandler) CancelAssignment(w http.ResponseWriter, r *http.Request) {
	assignmentID := r.PathValue("id")
	if strings.TrimSpace(assignmentID) == "" {
		httpx.WriteError(w, r, http.StatusBadRequest, "INVALID_ASSIGNMENT_ID", "Assignment ID is required in URL path")
		return
	}

	var req CancelAssignmentRequest
	if err := httpx.DecodeJSON(w, r, &req, 1024*64); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "INVALID_REQUEST_BODY", "Malformed or invalid JSON body")
		return
	}

	if err := req.Validate(); err != nil {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "VALIDATION_FAILED", err.Error())
		return
	}

	actorID := identityTransport.GetUserID(r.Context())

	cmd := application.CancelAssignmentCommand{
		ParcelID:    assignmentID,
		CancelledBy: actorID,
		Reason:      req.Reason,
	}

	err := h.cancelAssignmentUC.Execute(r.Context(), cmd)
	if err != nil {
		MapError(w, r, err)
		return
	}

	resp := CancelAssignmentResponse{
		AssignmentID: assignmentID,
		ParcelID:     assignmentID,
		Status:       "CANCELLED",
		EndedAt:      time.Now().UTC(),
		Reason:       req.Reason,
	}

	_ = httpx.WriteData(w, http.StatusOK, resp)
}

// ReassignCourier godoc
// @Summary      Reassign parcel to another courier
// @Description  Atomically cancels the active assignment (ASSIGNED only) and assigns a new courier. Requires DISPATCHER or ADMIN role.
// @Tags         dispatch
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path string true "Parcel ID"
// @Param        body body ReassignCourierRequest true "Reassignment payload"
// @Success      200 {object} application.AssignmentResultDTO
// @Failure      400 {object} httpx.ErrorEnvelope "Invalid parcel or courier ID"
// @Failure      403 {object} httpx.ErrorEnvelope "Forbidden"
// @Failure      409 {object} httpx.ErrorEnvelope "Parcel already picked up or courier ineligible"
// @Failure      422 {object} httpx.ErrorEnvelope "Validation failed"
// @Router       /api/v1/dispatch/assignments/{id}/reassign [post]
func (h *DispatchHandler) ReassignCourier(w http.ResponseWriter, r *http.Request) {
	if h.reassignCourierUC == nil {
		httpx.WriteError(w, r, http.StatusServiceUnavailable, "REASSIGN_UNAVAILABLE", "Courier reassignment is not configured")
		return
	}

	parcelID := strings.TrimSpace(r.PathValue("id"))
	if parcelID == "" {
		httpx.WriteError(w, r, http.StatusBadRequest, "INVALID_PARCEL_ID", "Parcel ID is required in URL path")
		return
	}

	var req ReassignCourierRequest
	if err := httpx.DecodeJSON(w, r, &req, 1024*64); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "INVALID_REQUEST_BODY", "Malformed or invalid JSON body")
		return
	}

	if details := req.Validate(); len(details) > 0 {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "VALIDATION_FAILED", "Validation failed for reassignment", details...)
		return
	}

	actorID := identityTransport.GetUserID(r.Context())
	dto, err := h.reassignCourierUC.Execute(r.Context(), application.ReassignCourierCommand{
		ParcelID:     parcelID,
		NewCourierID: req.CourierID,
		ReassignedBy: actorID,
		Reason:       req.Reason,
	})
	if err != nil {
		MapError(w, r, err)
		return
	}

	_ = httpx.WriteData(w, http.StatusOK, dto)
}

// RescheduleParcel handles POST /api/v1/dispatch/parcels/{id}/reschedule
func (h *DispatchHandler) RescheduleParcel(w http.ResponseWriter, r *http.Request) {
	parcelID := r.PathValue("id")
	if strings.TrimSpace(parcelID) == "" {
		httpx.WriteError(w, r, http.StatusBadRequest, "INVALID_PARCEL_ID", "Parcel ID is required in URL path")
		return
	}

	var req RescheduleParcelRequest
	if err := httpx.DecodeJSON(w, r, &req, 1024*64); err != nil {
		httpx.WriteError(w, r, http.StatusBadRequest, "INVALID_REQUEST_BODY", "Malformed or invalid JSON body")
		return
	}

	if details := req.Validate(); len(details) > 0 {
		httpx.WriteError(w, r, http.StatusUnprocessableEntity, "VALIDATION_FAILED", "Validation failed for reschedule request", details...)
		return
	}

	actorID := identityTransport.GetUserID(r.Context())

	cmd := application.RescheduleParcelCommand{
		ParcelID:    parcelID,
		CourierID:   req.CourierID,
		ScheduledBy: actorID,
		Notes:       req.Notes,
	}

	dto, err := h.rescheduleParcelUC.Execute(r.Context(), cmd)
	if err != nil {
		MapError(w, r, err)
		return
	}

	resp := AssignmentResponse{
		AssignmentID: dto.AssignmentID,
		ParcelID:     dto.ParcelID,
		CourierID:    dto.CourierID,
		AssignedBy:   dto.AssignedBy,
		Status:       dto.Status,
		AssignedAt:   dto.AssignedAt,
	}

	_ = httpx.WriteData(w, http.StatusOK, resp)
}
