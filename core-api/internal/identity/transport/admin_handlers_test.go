package transport_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/swiftdrop/core-api/internal/identity/application"
	"github.com/swiftdrop/core-api/internal/identity/domain"
	"github.com/swiftdrop/core-api/internal/identity/infrastructure"
	"github.com/swiftdrop/core-api/internal/identity/transport"
)

func setupAdminTestRouter() (*http.ServeMux, application.TokenProvider, *application.UserService, application.UserRepository) {
	hasher := infrastructure.NewStandardPasswordHasher()
	tokenProvider := infrastructure.NewJWTTokenProvider("test-secret-at-least-32-chars-long")
	userRepo := infrastructure.NewMockUserRepository(hasher)
	auditWriter := infrastructure.NewMockAuditWriter()

	userService := application.NewUserService(userRepo, auditWriter).WithPasswordHasher(hasher)
	security := transport.NewSecurityMiddleware(tokenProvider)
	adminHandler := transport.NewAdminHandler(userService)

	mux := http.NewServeMux()
	transport.RegisterAdminRoutes(mux, adminHandler, security)

	return mux, tokenProvider, userService, userRepo
}

func TestAdminHandler_ListUsers_and_UpdateRole(t *testing.T) {
	mux, tokenProvider, _, userRepo := setupAdminTestRouter()
	ctx := context.Background()

	adminToken, _ := tokenProvider.GenerateAccessToken(application.Principal{
		UserID: "usr_01HADMIN000000000000000001",
		Email:  "admin@swiftdrop.local",
		Role:   domain.RoleAdmin,
	})

	customerToken, _ := tokenProvider.GenerateAccessToken(application.Principal{
		UserID: "usr_01HCUST000000000000000005",
		Email:  "customer@swiftdrop.local",
		Role:   domain.RoleCustomer,
	})

	t.Run("GET /admin/users is denied (403) for non-admin customer", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/admin/users", nil)
		req.Header.Set("Authorization", "Bearer "+customerToken)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)

		if rec.Code != http.StatusForbidden {
			t.Fatalf("Expected 403 Forbidden, got %d", rec.Code)
		}
	})

	t.Run("GET /admin/users returns 200 and list of users for Admin", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/admin/users?limit=10", nil)
		req.Header.Set("Authorization", "Bearer "+adminToken)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("Expected 200 OK, got %d", rec.Code)
		}

		var res struct {
			Data struct {
				Items []transport.UserDTO `json:"items"`
				Total int                 `json:"total"`
			} `json:"data"`
		}
		if err := json.NewDecoder(rec.Body).Decode(&res); err != nil {
			t.Fatalf("Failed to decode response: %v", err)
		}

		if len(res.Data.Items) == 0 {
			t.Error("Expected user items in response")
		}
	})

	t.Run("PUT /admin/users/{id}/role promotes user to MERCHANT with tenant_id", func(t *testing.T) {
		customer, _ := userRepo.FindByEmail(ctx, "customer@swiftdrop.local")
		tenantID := "mrc_approved_store_999"

		payload, _ := json.Marshal(map[string]interface{}{
			"role":      "MERCHANT",
			"tenant_id": tenantID,
		})

		req := httptest.NewRequest(http.MethodPut, "/api/v1/admin/users/"+customer.ID+"/role", bytes.NewBuffer(payload))
		req.Header.Set("Authorization", "Bearer "+adminToken)
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("Expected 200 OK, got %d: %s", rec.Code, rec.Body.String())
		}

		var res struct {
			Data transport.UserDTO `json:"data"`
		}
		if err := json.NewDecoder(rec.Body).Decode(&res); err != nil {
			t.Fatalf("Failed to decode response: %v", err)
		}

		if res.Data.Role != domain.RoleMerchant {
			t.Errorf("Expected role MERCHANT, got %s", res.Data.Role)
		}
		if res.Data.TenantID == nil || *res.Data.TenantID != tenantID {
			t.Errorf("Expected tenant %s, got %v", tenantID, res.Data.TenantID)
		}
	})

	t.Run("PUT /admin/users/{id}/status suspends and reactivates a user", func(t *testing.T) {
		customer, _ := userRepo.FindByEmail(ctx, "customer@swiftdrop.local")

		// Suspend
		suspendPayload, _ := json.Marshal(map[string]interface{}{
			"status": "SUSPENDED",
		})
		req := httptest.NewRequest(http.MethodPut, "/api/v1/admin/users/"+customer.ID+"/status", bytes.NewBuffer(suspendPayload))
		req.Header.Set("Authorization", "Bearer "+adminToken)
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("Expected 200 OK on suspend, got %d: %s", rec.Code, rec.Body.String())
		}

		var res struct {
			Data transport.UserDTO `json:"data"`
		}
		_ = json.NewDecoder(rec.Body).Decode(&res)
		if res.Data.Status != domain.StatusSuspended {
			t.Errorf("Expected SUSPENDED status, got %s", res.Data.Status)
		}

		// Reactivate
		activePayload, _ := json.Marshal(map[string]interface{}{
			"status": "ACTIVE",
		})
		req2 := httptest.NewRequest(http.MethodPut, "/api/v1/admin/users/"+customer.ID+"/status", bytes.NewBuffer(activePayload))
		req2.Header.Set("Authorization", "Bearer "+adminToken)
		req2.Header.Set("Content-Type", "application/json")
		rec2 := httptest.NewRecorder()
		mux.ServeHTTP(rec2, req2)

		if rec2.Code != http.StatusOK {
			t.Fatalf("Expected 200 OK on reactivate, got %d: %s", rec2.Code, rec2.Body.String())
		}
	})

	t.Run("POST /admin/users creates DISPATCHER for Admin and rejects non-admin", func(t *testing.T) {
		payload, _ := json.Marshal(map[string]interface{}{
			"email":        "staff.dispatcher@swiftdrop.local",
			"password":     "SecurePass123!",
			"display_name": "Ruwan Jayawardena",
			"phone":        "+94771112233",
			"role":         "DISPATCHER",
		})
		// Non-admin rejected
		reqDenied := httptest.NewRequest(http.MethodPost, "/api/v1/admin/users", bytes.NewBuffer(payload))
		reqDenied.Header.Set("Authorization", "Bearer "+customerToken)
		reqDenied.Header.Set("Content-Type", "application/json")
		recDenied := httptest.NewRecorder()
		mux.ServeHTTP(recDenied, reqDenied)
		if recDenied.Code != http.StatusForbidden {
			t.Fatalf("Expected 403 Forbidden, got %d", recDenied.Code)
		}

		// Admin succeeds
		req := httptest.NewRequest(http.MethodPost, "/api/v1/admin/users", bytes.NewBuffer(payload))
		req.Header.Set("Authorization", "Bearer "+adminToken)
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusCreated {
			t.Fatalf("Expected 201 Created, got %d: %s", rec.Code, rec.Body.String())
		}

		var res struct {
			Data transport.UserDTO `json:"data"`
		}
		_ = json.NewDecoder(rec.Body).Decode(&res)
		if res.Data.Role != domain.RoleDispatcher || res.Data.Email != "staff.dispatcher@swiftdrop.local" {
			t.Fatalf("Unexpected created user DTO: %+v", res.Data)
		}

		// Duplicate email returns 409
		reqDup := httptest.NewRequest(http.MethodPost, "/api/v1/admin/users", bytes.NewBuffer(payload))
		reqDup.Header.Set("Authorization", "Bearer "+adminToken)
		reqDup.Header.Set("Content-Type", "application/json")
		recDup := httptest.NewRecorder()
		mux.ServeHTTP(recDup, reqDup)
		if recDup.Code != http.StatusConflict {
			t.Fatalf("Expected 409 Conflict for duplicate email, got %d", recDup.Code)
		}
	})

	t.Run("POST /admin/users auto-generates tenant_id for MERCHANT when omitted", func(t *testing.T) {
		payload, _ := json.Marshal(map[string]interface{}{
			"email":        "merchant.autogen@swiftdrop.local",
			"password":     "SecurePass123!",
			"display_name": "Lanka Exports",
			"role":         "MERCHANT",
		})
		req := httptest.NewRequest(http.MethodPost, "/api/v1/admin/users", bytes.NewBuffer(payload))
		req.Header.Set("Authorization", "Bearer "+adminToken)
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusCreated {
			t.Fatalf("Expected 201 Created, got %d: %s", rec.Code, rec.Body.String())
		}

		var res struct {
			Data transport.UserDTO `json:"data"`
		}
		_ = json.NewDecoder(rec.Body).Decode(&res)
		if res.Data.TenantID == nil || *res.Data.TenantID == "" {
			t.Fatalf("Expected auto-generated tenant_id in response, got %v", res.Data.TenantID)
		}
	})

	t.Run("DELETE /admin/users/{id} soft-deletes user and rejects non-admin or self", func(t *testing.T) {
		targetUser, err := userRepo.FindByEmail(ctx, "customer@swiftdrop.local")
		if err != nil {
			t.Fatalf("Failed to find customer: %v", err)
		}

		// Non-admin rejected
		reqDenied := httptest.NewRequest(http.MethodDelete, "/api/v1/admin/users/"+targetUser.ID, nil)
		reqDenied.Header.Set("Authorization", "Bearer "+customerToken)
		recDenied := httptest.NewRecorder()
		mux.ServeHTTP(recDenied, reqDenied)
		if recDenied.Code != http.StatusForbidden {
			t.Fatalf("Expected 403 Forbidden, got %d", recDenied.Code)
		}

		// Self-delete rejected
		reqSelf := httptest.NewRequest(http.MethodDelete, "/api/v1/admin/users/usr_01HADMIN000000000000000001", nil)
		reqSelf.Header.Set("Authorization", "Bearer "+adminToken)
		recSelf := httptest.NewRecorder()
		mux.ServeHTTP(recSelf, reqSelf)
		if recSelf.Code != http.StatusBadRequest {
			t.Fatalf("Expected 400 Bad Request for self-delete, got %d", recSelf.Code)
		}

		// Admin soft-deletes target user
		reqDel := httptest.NewRequest(http.MethodDelete, "/api/v1/admin/users/"+targetUser.ID, nil)
		reqDel.Header.Set("Authorization", "Bearer "+adminToken)
		recDel := httptest.NewRecorder()
		mux.ServeHTTP(recDel, reqDel)
		if recDel.Code != http.StatusOK {
			t.Fatalf("Expected 200 OK on delete, got %d: %s", recDel.Code, recDel.Body.String())
		}

		// Second delete returns 404 since user is soft-deleted
		reqDel2 := httptest.NewRequest(http.MethodDelete, "/api/v1/admin/users/"+targetUser.ID, nil)
		reqDel2.Header.Set("Authorization", "Bearer "+adminToken)
		recDel2 := httptest.NewRecorder()
		mux.ServeHTTP(recDel2, reqDel2)
		if recDel2.Code != http.StatusNotFound {
			t.Fatalf("Expected 404 Not Found on second delete, got %d", recDel2.Code)
		}
	})
}
