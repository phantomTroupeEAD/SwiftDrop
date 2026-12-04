package transport

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/swiftdrop/core-api/internal/identity/application"
	"github.com/swiftdrop/core-api/internal/identity/domain"
)

// AdminHandler handles HTTP requests for user governance and administrative operations.
type AdminHandler struct {
	userService *application.UserService
}

// NewAdminHandler constructs an AdminHandler.
func NewAdminHandler(userService *application.UserService) *AdminHandler {
	return &AdminHandler{
		userService: userService,
	}
}

// ListUsers godoc
// @Summary      List users in the system
// @Description  Retrieves a paginated list of users with optional role filtering. Requires ADMIN role.
// @Tags         admin
// @Produce      json
// @Security     BearerAuth
// @Param        role query string false "Filter by role (CUSTOMER, MERCHANT, COURIER, DISPATCHER, ADMIN)"
// @Param        limit query int false "Maximum number of items to return (default 20)"
// @Param        offset query int false "Number of items to skip (default 0)"
// @Success      200 {object} UserListEnvelope
// @Failure      400 {object} ErrorEnvelope "Invalid role filter"
// @Failure      401 {object} ErrorEnvelope "Unauthorized"
// @Failure      403 {object} ErrorEnvelope "Forbidden - Admin only"
// @Router       /api/v1/admin/users [get]
func (h *AdminHandler) ListUsers(w http.ResponseWriter, r *http.Request) {
	var roleFilter *domain.Role
	roleQuery := strings.TrimSpace(r.URL.Query().Get("role"))
	if roleQuery != "" {
		parsedRole, err := domain.ParseRole(roleQuery)
		if err != nil {
			writeJSONError(w, http.StatusBadRequest, "INVALID_ROLE", "Unrecognized role filter parameter")
			return
		}
		roleFilter = &parsedRole
	}

	limit := 20
	if l := r.URL.Query().Get("limit"); l != "" {
		if val, err := strconv.Atoi(l); err == nil && val > 0 {
			limit = val
		}
	}

	offset := 0
	if o := r.URL.Query().Get("offset"); o != "" {
		if val, err := strconv.Atoi(o); err == nil && val >= 0 {
			offset = val
		}
	}

	users, total, err := h.userService.ListUsers(r.Context(), roleFilter, limit, offset)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to retrieve user directory")
		return
	}

	userDTOs := make([]UserDTO, 0, len(users))
	for _, u := range users {
		userDTOs = append(userDTOs, toUserDTO(u))
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(SingleDataEnvelope{
		Data: map[string]interface{}{
			"items":  userDTOs,
			"total":  total,
			"limit":  limit,
			"offset": offset,
		},
	})
}

// CreateUser godoc
// @Summary      Create user account
// @Description  Creates an active user account with an explicit role (e.g., DISPATCHER, COURIER, ADMIN). Requires ADMIN role.
// @Tags         admin
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        body body CreateUserRequest true "New user payload"
// @Success      201 {object} UserProfileResponse
// @Failure      400 {object} ErrorEnvelope "Invalid email, phone, role, or weak password"
// @Failure      401 {object} ErrorEnvelope "Unauthorized"
// @Failure      403 {object} ErrorEnvelope "Forbidden - Admin only"
// @Failure      409 {object} ErrorEnvelope "Email already registered"
// @Router       /api/v1/admin/users [post]
func (h *AdminHandler) CreateUser(w http.ResponseWriter, r *http.Request) {
	principal, ok := GetPrincipal(r.Context())
	if !ok || principal == nil {
		writeJSONError(w, http.StatusUnauthorized, "AUTH_UNAUTHORIZED", "Authentication required")
		return
	}

	var req CreateUserRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "INVALID_REQUEST_PAYLOAD", "Malformed JSON body")
		return
	}

	if !domain.IsValidRole(req.Role) {
		writeJSONError(w, http.StatusBadRequest, "INVALID_ROLE", "Target role is unrecognized or invalid")
		return
	}

	created, err := h.userService.CreateUser(r.Context(), *principal, application.CreateUserCommand{
		Email:       req.Email,
		Password:    req.Password,
		DisplayName: req.DisplayName,
		Phone:       req.Phone,
		Role:        req.Role,
		TenantID:    req.TenantID,
	})
	if err != nil {
		switch {
		case errors.Is(err, domain.ErrForbidden):
			writeJSONError(w, http.StatusForbidden, "AUTH_FORBIDDEN", "Only Administrators can create users")
		case errors.Is(err, domain.ErrEmailAlreadyExists):
			writeJSONError(w, http.StatusConflict, "EMAIL_ALREADY_EXISTS", "A user with this email already exists")
		case errors.Is(err, domain.ErrInvalidEmail):
			writeJSONError(w, http.StatusBadRequest, "INVALID_EMAIL", "Valid email address is required")
		case errors.Is(err, domain.ErrWeakPassword):
			writeJSONError(w, http.StatusBadRequest, "WEAK_PASSWORD", "Password does not meet security requirements (minimum 8 chars with letter and digit)")
		case errors.Is(err, domain.ErrInvalidPhone):
			writeJSONError(w, http.StatusBadRequest, "INVALID_PHONE", "Phone must be in E.164 format (e.g., +94771234567)")
		case errors.Is(err, domain.ErrInvalidRole):
			writeJSONError(w, http.StatusBadRequest, "INVALID_ROLE", "Target role is unrecognized or invalid")
		case errors.Is(err, domain.ErrTenantRequired):
			writeJSONError(w, http.StatusBadRequest, "TENANT_REQUIRED", "tenant_id is required when assigning the MERCHANT role")
		default:
			writeJSONError(w, http.StatusBadRequest, "INVALID_REQUEST_PAYLOAD", err.Error())
		}
		return
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(SingleDataEnvelope{
		Data: toUserDTO(created),
	})
}

// UpdateRole godoc
// @Summary      Update user role and merchant tenant
// @Description  Promotes or reassigns a user's role and optional merchant tenant context. Requires ADMIN role.
// @Tags         admin
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path string true "User ID"
// @Param        body body UpdateUserRoleRequest true "Role update payload"
// @Success      200 {object} UserProfileResponse
// @Failure      400 {object} ErrorEnvelope "Invalid role or missing tenant_id"
// @Failure      401 {object} ErrorEnvelope "Unauthorized"
// @Failure      403 {object} ErrorEnvelope "Forbidden - Admin only"
// @Failure      404 {object} ErrorEnvelope "User not found"
// @Router       /api/v1/admin/users/{id}/role [put]
func (h *AdminHandler) UpdateRole(w http.ResponseWriter, r *http.Request) {
	targetUserID := strings.TrimSpace(r.PathValue("id"))
	if targetUserID == "" {
		writeJSONError(w, http.StatusBadRequest, "INVALID_USER_ID", "Target user ID parameter is required")
		return
	}

	principal, ok := GetPrincipal(r.Context())
	if !ok || principal == nil {
		writeJSONError(w, http.StatusUnauthorized, "AUTH_UNAUTHORIZED", "Authentication required")
		return
	}

	var req UpdateUserRoleRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "INVALID_REQUEST_PAYLOAD", "Malformed JSON body")
		return
	}

	if !domain.IsValidRole(req.Role) {
		writeJSONError(w, http.StatusBadRequest, "INVALID_ROLE", "Target role is unrecognized or invalid")
		return
	}

	err := h.userService.UpdateUserRole(r.Context(), *principal, targetUserID, req.Role, req.TenantID)
	if err != nil {
		switch {
		case errors.Is(err, domain.ErrUserNotFound):
			writeJSONError(w, http.StatusNotFound, "USER_NOT_FOUND", "Target user does not exist")
		case errors.Is(err, domain.ErrForbidden):
			writeJSONError(w, http.StatusForbidden, "AUTH_FORBIDDEN", "Only Administrators can modify user roles")
		default:
			writeJSONError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to update user role")
		}
		return
	}

	updatedUser, err := h.userService.GetProfile(r.Context(), targetUserID)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load updated profile")
		return
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(SingleDataEnvelope{
		Data: toUserDTO(updatedUser),
	})
}

// UpdateStatus godoc
// @Summary      Update user account status
// @Description  Suspends or reactivates a user's account. Requires ADMIN role.
// @Tags         admin
// @Accept       json
// @Produce      json
// @Security     BearerAuth
// @Param        id path string true "User ID"
// @Param        body body UpdateUserStatusRequest true "Status update payload"
// @Success      200 {object} UserProfileResponse
// @Failure      400 {object} ErrorEnvelope "Invalid status"
// @Failure      401 {object} ErrorEnvelope "Unauthorized"
// @Failure      403 {object} ErrorEnvelope "Forbidden - Admin only"
// @Failure      404 {object} ErrorEnvelope "User not found"
// @Router       /api/v1/admin/users/{id}/status [put]
func (h *AdminHandler) UpdateStatus(w http.ResponseWriter, r *http.Request) {
	targetUserID := strings.TrimSpace(r.PathValue("id"))
	if targetUserID == "" {
		writeJSONError(w, http.StatusBadRequest, "INVALID_USER_ID", "Target user ID parameter is required")
		return
	}

	principal, ok := GetPrincipal(r.Context())
	if !ok || principal == nil {
		writeJSONError(w, http.StatusUnauthorized, "AUTH_UNAUTHORIZED", "Authentication required")
		return
	}

	var req UpdateUserStatusRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "INVALID_REQUEST_PAYLOAD", "Malformed JSON body")
		return
	}

	if req.Status != domain.StatusActive && req.Status != domain.StatusSuspended {
		writeJSONError(w, http.StatusBadRequest, "INVALID_STATUS", "Status must be ACTIVE or SUSPENDED")
		return
	}

	err := h.userService.UpdateUserStatus(r.Context(), *principal, targetUserID, req.Status)
	if err != nil {
		switch {
		case errors.Is(err, domain.ErrUserNotFound):
			writeJSONError(w, http.StatusNotFound, "USER_NOT_FOUND", "Target user does not exist")
		case errors.Is(err, domain.ErrForbidden):
			writeJSONError(w, http.StatusForbidden, "AUTH_FORBIDDEN", "Only Administrators can modify user status")
		case errors.Is(err, domain.ErrUserHasActiveDeliveries):
			writeJSONError(w, http.StatusConflict, "COURIER_HAS_IN_TRANSIT_PARCELS", "Courier has active in-transit deliveries; complete or resolve them before suspending")
		default:
			writeJSONError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to update user status")
		}
		return
	}

	updatedUser, err := h.userService.GetProfile(r.Context(), targetUserID)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load updated profile")
		return
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(SingleDataEnvelope{
		Data: toUserDTO(updatedUser),
	})
}

// DeleteUser godoc
// @Summary      Soft-delete user account
// @Description  Marks a user account as soft-deleted so it cannot log in or appear in any directory. Requires ADMIN role.
// @Tags         admin
// @Produce      json
// @Security     BearerAuth
// @Param        id path string true "User ID"
// @Success      200 {object} SingleDataEnvelope
// @Failure      400 {object} ErrorEnvelope "Invalid user ID or self-delete attempt"
// @Failure      401 {object} ErrorEnvelope "Unauthorized"
// @Failure      403 {object} ErrorEnvelope "Forbidden - Admin only"
// @Failure      404 {object} ErrorEnvelope "User not found"
// @Router       /api/v1/admin/users/{id} [delete]
func (h *AdminHandler) DeleteUser(w http.ResponseWriter, r *http.Request) {
	targetUserID := strings.TrimSpace(r.PathValue("id"))
	if targetUserID == "" {
		writeJSONError(w, http.StatusBadRequest, "INVALID_USER_ID", "Target user ID parameter is required")
		return
	}

	principal, ok := GetPrincipal(r.Context())
	if !ok || principal == nil {
		writeJSONError(w, http.StatusUnauthorized, "AUTH_UNAUTHORIZED", "Authentication required")
		return
	}

	err := h.userService.DeleteUser(r.Context(), *principal, targetUserID)
	if err != nil {
		switch {
		case errors.Is(err, domain.ErrUserNotFound):
			writeJSONError(w, http.StatusNotFound, "USER_NOT_FOUND", "Target user does not exist")
		case errors.Is(err, domain.ErrForbidden):
			writeJSONError(w, http.StatusForbidden, "AUTH_FORBIDDEN", "Only Administrators can delete users")
		case errors.Is(err, domain.ErrCannotDeleteSelf):
			writeJSONError(w, http.StatusBadRequest, "CANNOT_DELETE_SELF", "You cannot delete your own account")
		case errors.Is(err, domain.ErrUserHasActiveDeliveries):
			writeJSONError(w, http.StatusConflict, "COURIER_HAS_IN_TRANSIT_PARCELS", "Courier has active in-transit deliveries; complete or resolve them before deleting")
		default:
			writeJSONError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to delete user")
		}
		return
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(SingleDataEnvelope{
		Data: map[string]string{
			"id":     targetUserID,
			"status": string(domain.StatusDeleted),
		},
	})
}
