package transport_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"

	"github.com/swiftdrop/core-api/internal/dispatch/application"
	"github.com/swiftdrop/core-api/internal/dispatch/domain"
	"github.com/swiftdrop/core-api/internal/dispatch/transport"
	identityApp "github.com/swiftdrop/core-api/internal/identity/application"
	identityDomain "github.com/swiftdrop/core-api/internal/identity/domain"
	identityInfra "github.com/swiftdrop/core-api/internal/identity/infrastructure"
	identityTransport "github.com/swiftdrop/core-api/internal/identity/transport"
)

type stubCourierAccountCreator struct {
	calls int
	err   error
	users map[string]string
}

func (s *stubCourierAccountCreator) CreateCourierAccount(_ context.Context, _, _, email, _, _, _ string) (string, error) {
	s.calls++
	if s.err != nil {
		return "", s.err
	}
	if _, exists := s.users[email]; exists {
		return "", application.ErrEmailAlreadyExists
	}
	id := uuid.New().String()
	s.users[email] = id
	return id, nil
}

type stubEmployeeCodeGen struct {
	seq int
}

func (g *stubEmployeeCodeGen) NextEmployeeCode(_ context.Context) (string, error) {
	g.seq++
	return fmt.Sprintf("CR-%04d", 1000+g.seq), nil
}

func TestDispatchHandler_OnboardCourier(t *testing.T) {
	courierRepo := &mockCourierRepo{
		couriers: make(map[uuid.UUID]*domain.Courier),
	}
	creator := &stubCourierAccountCreator{users: make(map[string]string)}
	regUC := application.NewRegisterCourierUseCase(courierRepo, courierRepo).
		WithEmployeeCodeGenerator(&stubEmployeeCodeGen{})
	onboardUC := application.NewOnboardCourierUseCase(creator, regUC)

	handler := transport.NewDispatchHandler(regUC, nil, nil, nil, nil, nil).WithOnboardCourier(onboardUC)
	tokenProv := identityInfra.NewJWTTokenProvider("test-secret-at-least-32-chars-long")
	sec := identityTransport.NewSecurityMiddleware(tokenProv)

	mux := http.NewServeMux()
	transport.RegisterRoutes(mux, handler, transport.NewCourierShiftHandler(nil), sec)

	dispToken, _ := tokenProv.GenerateAccessToken(identityApp.Principal{
		UserID: uuid.New().String(),
		Email:  "dispatcher@swiftdrop.local",
		Role:   identityDomain.RoleDispatcher,
	})
	custToken, _ := tokenProv.GenerateAccessToken(identityApp.Principal{
		UserID: uuid.New().String(),
		Email:  "customer@swiftdrop.local",
		Role:   identityDomain.RoleCustomer,
	})

	t.Run("DISPATCHER onboards new courier in one step", func(t *testing.T) {
		body, _ := json.Marshal(map[string]any{
			"email":           "courier.one@swiftdrop.local",
			"password":        "SecurePass123!",
			"display_name":    "Amal Perera",
			"phone":           "+94771234567",
			"employee_code":   "EMP-901",
			"vehicle_type":    "MOTORCYCLE",
			"max_capacity":    15,
			"current_zone_id": "ZONE_COLOMBO_01",
		})
		req := httptest.NewRequest(http.MethodPost, "/api/v1/dispatch/couriers/onboard", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+dispToken)
		rec := httptest.NewRecorder()

		mux.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusCreated, rec.Code)

		var env struct {
			Data transport.CourierProfileResponse `json:"data"`
		}
		assert.NoError(t, json.NewDecoder(rec.Body).Decode(&env))
		assert.Equal(t, "EMP-901", env.Data.EmployeeCode)
		assert.Equal(t, "MOTORCYCLE", env.Data.VehicleType)
		assert.Equal(t, "OFF_SHIFT", env.Data.Status)
		assert.True(t, env.Data.IsActive)
		assert.Equal(t, 1, creator.calls)
	})

	t.Run("CUSTOMER is forbidden (403)", func(t *testing.T) {
		body, _ := json.Marshal(map[string]any{
			"email":           "denied@swiftdrop.local",
			"password":        "SecurePass123!",
			"display_name":    "Denied",
			"employee_code":   "EMP-902",
			"vehicle_type":    "VAN",
			"current_zone_id": "ZONE_COLOMBO_01",
		})
		req := httptest.NewRequest(http.MethodPost, "/api/v1/dispatch/couriers/onboard", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+custToken)
		rec := httptest.NewRecorder()

		mux.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusForbidden, rec.Code)
	})

	t.Run("Invalid fleet fields fail before creating identity user", func(t *testing.T) {
		prevCalls := creator.calls
		body, _ := json.Marshal(map[string]any{
			"email":           "badfleet@swiftdrop.local",
			"password":        "SecurePass123!",
			"display_name":    "Bad Fleet",
			"employee_code":   "EMP-903",
			"vehicle_type":    "HELICOPTER",
			"current_zone_id": "ZONE_COLOMBO_01",
		})
		req := httptest.NewRequest(http.MethodPost, "/api/v1/dispatch/couriers/onboard", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+dispToken)
		rec := httptest.NewRecorder()

		mux.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Equal(t, prevCalls, creator.calls)
	})

	t.Run("Duplicate email returns 409 EMAIL_ALREADY_EXISTS", func(t *testing.T) {
		body, _ := json.Marshal(map[string]any{
			"email":           "courier.one@swiftdrop.local",
			"password":        "SecurePass123!",
			"display_name":    "Dup",
			"employee_code":   "EMP-904",
			"vehicle_type":    "VAN",
			"current_zone_id": "ZONE_COLOMBO_01",
		})
		req := httptest.NewRequest(http.MethodPost, "/api/v1/dispatch/couriers/onboard", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+dispToken)
		rec := httptest.NewRecorder()

		mux.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusConflict, rec.Code)
	})

	t.Run("Omitted employee_code is auto-generated sequentially", func(t *testing.T) {
		body, _ := json.Marshal(map[string]any{
			"email":           "courier.auto@swiftdrop.local",
			"password":        "SecurePass123!",
			"display_name":    "Auto Code",
			"vehicle_type":    "VAN",
			"current_zone_id": "ZONE_COLOMBO_01",
		})
		req := httptest.NewRequest(http.MethodPost, "/api/v1/dispatch/couriers/onboard", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+dispToken)
		rec := httptest.NewRecorder()

		mux.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusCreated, rec.Code)

		var env struct {
			Data transport.CourierProfileResponse `json:"data"`
		}
		assert.NoError(t, json.NewDecoder(rec.Body).Decode(&env))
		assert.Equal(t, "CR-1001", env.Data.EmployeeCode)
	})
}

func TestCourierShiftHandler_GetShift(t *testing.T) {
	courierID := uuid.New()
	courier, _ := domain.NewCourier(courierID, "CR-5001", domain.VehicleType("MOTORCYCLE"), 10, "ZONE_COLOMBO_01")
	courierRepo := &mockCourierRepo{
		couriers: map[uuid.UUID]*domain.Courier{
			courierID: courier,
		},
	}

	tokenProv := identityInfra.NewJWTTokenProvider("test-secret-at-least-32-chars-long")
	sec := identityTransport.NewSecurityMiddleware(tokenProv)
	mux := http.NewServeMux()
	transport.RegisterRoutes(
		mux,
		transport.NewDispatchHandler(nil, nil, nil, nil, nil, nil),
		transport.NewCourierShiftHandler(nil).WithCourierRepo(courierRepo),
		sec,
	)

	courierToken, _ := tokenProv.GenerateAccessToken(identityApp.Principal{
		UserID: courierID.String(),
		Email:  "courier@swiftdrop.local",
		Role:   identityDomain.RoleCourier,
	})

	req := httptest.NewRequest(http.MethodGet, "/api/v1/courier/shift", nil)
	req.Header.Set("Authorization", "Bearer "+courierToken)
	rec := httptest.NewRecorder()

	mux.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusOK, rec.Code)

	var env struct {
		Data transport.ShiftStatusResponse `json:"data"`
	}
	assert.NoError(t, json.NewDecoder(rec.Body).Decode(&env))
	assert.Equal(t, "OFF_SHIFT", env.Data.NewStatus)
}

func TestDispatchHandler_ReassignCourier_AuthAndValidation(t *testing.T) {
	courierRepo := &mockCourierRepo{couriers: make(map[uuid.UUID]*domain.Courier)}
	asgnRepo := &mockAssignmentRepo{assignments: make(map[uuid.UUID]*domain.CourierAssignment)}
	parcelUpdater := &mockParcelUpdater{statuses: make(map[uuid.UUID]string)}
	txMgr := &mockTxManager{}
	outbox := &mockOutboxWriter{}

	reassignUC := application.NewReassignCourierUseCase(txMgr, courierRepo, asgnRepo, parcelUpdater, outbox)
	handler := transport.NewDispatchHandler(nil, nil, nil, nil, nil, nil).WithReassignCourier(reassignUC)

	tokenProv := identityInfra.NewJWTTokenProvider("test-secret-at-least-32-chars-long")
	sec := identityTransport.NewSecurityMiddleware(tokenProv)
	mux := http.NewServeMux()
	transport.RegisterRoutes(mux, handler, transport.NewCourierShiftHandler(nil), sec)

	dispToken, _ := tokenProv.GenerateAccessToken(identityApp.Principal{
		UserID: uuid.New().String(),
		Email:  "dispatcher@swiftdrop.local",
		Role:   identityDomain.RoleDispatcher,
	})
	custToken, _ := tokenProv.GenerateAccessToken(identityApp.Principal{
		UserID: uuid.New().String(),
		Email:  "customer@swiftdrop.local",
		Role:   identityDomain.RoleCustomer,
	})

	parcelID := uuid.New()
	t.Run("CUSTOMER is forbidden (403)", func(t *testing.T) {
		body, _ := json.Marshal(map[string]any{
			"courier_id": uuid.New().String(),
			"reason":     "Vehicle issue",
		})
		req := httptest.NewRequest(http.MethodPost, "/api/v1/dispatch/assignments/"+parcelID.String()+"/reassign", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+custToken)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusForbidden, rec.Code)
	})

	t.Run("Missing reason returns 422 VALIDATION_FAILED", func(t *testing.T) {
		body, _ := json.Marshal(map[string]any{
			"courier_id": uuid.New().String(),
			"reason":     "",
		})
		req := httptest.NewRequest(http.MethodPost, "/api/v1/dispatch/assignments/"+parcelID.String()+"/reassign", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+dispToken)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusUnprocessableEntity, rec.Code)
	})
}

type stubCourierParcelsReader struct {
	page *application.CourierParcelsPageDTO
	err  error
}

func (s *stubCourierParcelsReader) ListCourierParcels(_ context.Context, _ uuid.UUID, _, _ string, _, _ int) (*application.CourierParcelsPageDTO, error) {
	return s.page, s.err
}

func TestDispatchHandler_GetCourierParcels(t *testing.T) {
	courierID := uuid.New()
	reader := &stubCourierParcelsReader{
		page: &application.CourierParcelsPageDTO{
			Courier: application.CourierLoadDTO{
				CourierID:    courierID.String(),
				Name:         "Kasun Perera",
				EmployeeCode: "CR-1001",
				Status:       domain.ShiftStatus("ON_SHIFT"),
			},
			Summary: application.CourierParcelsSummaryDTO{
				Assigned:   1,
				Delivering: 2,
				Delivered:  5,
				Cancelled:  1,
				Total:      9,
			},
			Items:      []application.CourierParcelItemDTO{},
			Page:       1,
			PerPage:    20,
			TotalItems: 0,
		},
	}

	handler := transport.NewDispatchHandler(nil, nil, nil, nil, nil, nil).
		WithCourierParcelsQuery(application.NewGetCourierParcelsQueryHandler(reader))

	tokenProv := identityInfra.NewJWTTokenProvider("test-secret-at-least-32-chars-long")
	sec := identityTransport.NewSecurityMiddleware(tokenProv)
	mux := http.NewServeMux()
	transport.RegisterRoutes(mux, handler, transport.NewCourierShiftHandler(nil), sec)

	dispToken, _ := tokenProv.GenerateAccessToken(identityApp.Principal{
		UserID: uuid.New().String(),
		Email:  "dispatcher@swiftdrop.local",
		Role:   identityDomain.RoleDispatcher,
	})
	custToken, _ := tokenProv.GenerateAccessToken(identityApp.Principal{
		UserID: uuid.New().String(),
		Email:  "customer@swiftdrop.local",
		Role:   identityDomain.RoleCustomer,
	})

	t.Run("CUSTOMER is forbidden (403)", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/dispatch/couriers/"+courierID.String()+"/parcels", nil)
		req.Header.Set("Authorization", "Bearer "+custToken)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusForbidden, rec.Code)
	})

	t.Run("Invalid UUID returns 400", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/dispatch/couriers/not-a-uuid/parcels", nil)
		req.Header.Set("Authorization", "Bearer "+dispToken)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusBadRequest, rec.Code)
	})

	t.Run("DISPATCHER receives courier summary and parcels (200)", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/dispatch/couriers/"+courierID.String()+"/parcels?category=ASSIGNED", nil)
		req.Header.Set("Authorization", "Bearer "+dispToken)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusOK, rec.Code)

		var env struct {
			Data application.CourierParcelsPageDTO `json:"data"`
		}
		assert.NoError(t, json.NewDecoder(rec.Body).Decode(&env))
		assert.Equal(t, "CR-1001", env.Data.Courier.EmployeeCode)
		assert.Equal(t, 1, env.Data.Summary.Assigned)
		assert.Equal(t, 2, env.Data.Summary.Delivering)
		assert.Equal(t, 5, env.Data.Summary.Delivered)
		assert.Equal(t, 1, env.Data.Summary.Cancelled)
	})
}

type stubParcelParticipantsReader struct {
	dto *application.ParcelParticipantsDTO
}

func (s *stubParcelParticipantsReader) GetParcelParticipants(_ context.Context, _ uuid.UUID) (*application.ParcelParticipantsDTO, error) {
	return s.dto, nil
}

func TestDispatchHandler_GetParcelParticipants(t *testing.T) {
	parcelID := uuid.New()
	reader := &stubParcelParticipantsReader{
		dto: &application.ParcelParticipantsDTO{
			ParcelID: parcelID.String(),
			Courier: &application.ParcelCourierParticipantDTO{
				ID:           uuid.New().String(),
				Name:         "Kasun Perera",
				EmployeeCode: "CR-1001",
			},
			AssignedBy: &application.ParcelParticipantDTO{
				ID:   uuid.New().String(),
				Name: "Kamal Dispatcher",
				Role: "DISPATCHER",
			},
			ActorNames: map[string]string{},
		},
	}

	handler := transport.NewDispatchHandler(nil, nil, nil, nil, nil, nil).
		WithParcelParticipantsQuery(application.NewGetParcelParticipantsQueryHandler(reader))

	tokenProv := identityInfra.NewJWTTokenProvider("test-secret-at-least-32-chars-long")
	sec := identityTransport.NewSecurityMiddleware(tokenProv)
	mux := http.NewServeMux()
	transport.RegisterRoutes(mux, handler, transport.NewCourierShiftHandler(nil), sec)

	dispToken, _ := tokenProv.GenerateAccessToken(identityApp.Principal{
		UserID: uuid.New().String(),
		Email:  "dispatcher@swiftdrop.local",
		Role:   identityDomain.RoleDispatcher,
	})
	custToken, _ := tokenProv.GenerateAccessToken(identityApp.Principal{
		UserID: uuid.New().String(),
		Email:  "customer@swiftdrop.local",
		Role:   identityDomain.RoleCustomer,
	})

	reqDenied := httptest.NewRequest(http.MethodGet, "/api/v1/dispatch/parcels/"+parcelID.String()+"/participants", nil)
	reqDenied.Header.Set("Authorization", "Bearer "+custToken)
	recDenied := httptest.NewRecorder()
	mux.ServeHTTP(recDenied, reqDenied)
	assert.Equal(t, http.StatusForbidden, recDenied.Code)

	reqOK := httptest.NewRequest(http.MethodGet, "/api/v1/dispatch/parcels/"+parcelID.String()+"/participants", nil)
	reqOK.Header.Set("Authorization", "Bearer "+dispToken)
	recOK := httptest.NewRecorder()
	mux.ServeHTTP(recOK, reqOK)
	assert.Equal(t, http.StatusOK, recOK.Code)

	var env struct {
		Data application.ParcelParticipantsDTO `json:"data"`
	}
	assert.NoError(t, json.NewDecoder(recOK.Body).Decode(&env))
	assert.Equal(t, "Kasun Perera", env.Data.Courier.Name)
	assert.Equal(t, "Kamal Dispatcher", env.Data.AssignedBy.Name)
}
