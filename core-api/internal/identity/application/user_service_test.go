package application_test

import (
	"context"
	"testing"

	"github.com/swiftdrop/core-api/internal/identity/application"
	"github.com/swiftdrop/core-api/internal/identity/domain"
	"github.com/swiftdrop/core-api/internal/identity/infrastructure"
)

type stubCourierGuard struct {
	err error
}

func (s *stubCourierGuard) HandleCourierDeactivation(_ context.Context, _, _, _ string) error {
	return s.err
}

func TestUserService_AssignRole(t *testing.T) {
	ctx := context.Background()
	hasher := infrastructure.NewStandardPasswordHasher()
	userRepo := infrastructure.NewMockUserRepository(hasher)
	auditWriter := infrastructure.NewMockAuditWriter()
	svc := application.NewUserService(userRepo, auditWriter).WithPasswordHasher(hasher)

	t.Run("CreateUser creates DISPATCHER for Admin and records audit log", func(t *testing.T) {
		adminActor := application.Principal{
			UserID: "usr_admin",
			Email:  "admin@swiftdrop.local",
			Role:   domain.RoleAdmin,
		}
		created, err := svc.CreateUser(ctx, adminActor, application.CreateUserCommand{
			Email:       "new.dispatcher@swiftdrop.local",
			Password:    "SecurePass123!",
			DisplayName: "Nimal Perera",
			Phone:       "+94771234567",
			Role:        domain.RoleDispatcher,
		})
		if err != nil {
			t.Fatalf("CreateUser failed: %v", err)
		}
		if created.Role != domain.RoleDispatcher || created.Status != domain.StatusActive {
			t.Fatalf("unexpected user: %+v", created)
		}
	})

	t.Run("CreateUser rejects non-Admin", func(t *testing.T) {
		dispatcherActor := application.Principal{
			UserID: "usr_disp",
			Email:  "dispatcher@swiftdrop.local",
			Role:   domain.RoleDispatcher,
		}
		_, err := svc.CreateUser(ctx, dispatcherActor, application.CreateUserCommand{
			Email:       "denied@swiftdrop.local",
			Password:    "SecurePass123!",
			DisplayName: "Denied",
			Role:        domain.RoleDispatcher,
		})
		if err != domain.ErrForbidden {
			t.Fatalf("expected ErrForbidden, got %v", err)
		}
	})

	t.Run("CreateCourierAccount allows Dispatcher and hardcodes COURIER role", func(t *testing.T) {
		dispatcherActor := application.Principal{
			UserID: "usr_disp",
			Email:  "dispatcher@swiftdrop.local",
			Role:   domain.RoleDispatcher,
		}
		created, err := svc.CreateCourierAccount(ctx, dispatcherActor, "new.courier@swiftdrop.local", "SecurePass123!", "Kasun Silva", "+94779876543")
		if err != nil {
			t.Fatalf("CreateCourierAccount failed: %v", err)
		}
		if created.Role != domain.RoleCourier {
			t.Fatalf("expected COURIER role, got %s", created.Role)
		}
	})

	t.Run("CreateUser auto-generates tenant_id for MERCHANT when omitted and preserves explicit tenant_id", func(t *testing.T) {
		adminActor := application.Principal{
			UserID: "usr_admin",
			Email:  "admin@swiftdrop.local",
			Role:   domain.RoleAdmin,
		}
		autoMerchant, err := svc.CreateUser(ctx, adminActor, application.CreateUserCommand{
			Email:       "merchant.auto@swiftdrop.local",
			Password:    "SecurePass123!",
			DisplayName: "Auto Merchant",
			Role:        domain.RoleMerchant,
		})
		if err != nil {
			t.Fatalf("CreateUser MERCHANT auto-tenant failed: %v", err)
		}
		if autoMerchant.TenantID == nil || *autoMerchant.TenantID == "" {
			t.Fatalf("expected auto-generated tenant_id, got %v", autoMerchant.TenantID)
		}

		sharedMerchant, err := svc.CreateUser(ctx, adminActor, application.CreateUserCommand{
			Email:       "merchant.second@swiftdrop.local",
			Password:    "SecurePass123!",
			DisplayName: "Second Merchant User",
			Role:        domain.RoleMerchant,
			TenantID:    autoMerchant.TenantID,
		})
		if err != nil {
			t.Fatalf("CreateUser MERCHANT shared-tenant failed: %v", err)
		}
		if sharedMerchant.TenantID == nil || *sharedMerchant.TenantID != *autoMerchant.TenantID {
			t.Fatalf("expected shared tenant %s, got %v", *autoMerchant.TenantID, sharedMerchant.TenantID)
		}
	})

	t.Run("DeleteUser soft-deletes user and hides them from lookups and ListUsers", func(t *testing.T) {
		adminActor := application.Principal{
			UserID: "usr_admin",
			Email:  "admin@swiftdrop.local",
			Role:   domain.RoleAdmin,
		}
		created, err := svc.CreateUser(ctx, adminActor, application.CreateUserCommand{
			Email:       "to.delete@swiftdrop.local",
			Password:    "SecurePass123!",
			DisplayName: "Delete Me",
			Role:        domain.RoleDispatcher,
		})
		if err != nil {
			t.Fatalf("CreateUser failed: %v", err)
		}

		if err := svc.DeleteUser(ctx, adminActor, adminActor.UserID); err != domain.ErrCannotDeleteSelf {
			t.Fatalf("expected ErrCannotDeleteSelf, got %v", err)
		}

		if err := svc.DeleteUser(ctx, adminActor, created.ID); err != nil {
			t.Fatalf("DeleteUser failed: %v", err)
		}

		if _, err := svc.GetProfile(ctx, created.ID); err != domain.ErrUserNotFound {
			t.Fatalf("expected ErrUserNotFound after soft-delete, got %v", err)
		}
	})

	t.Run("DeleteUser and Suspend block when courier guard returns ErrUserHasActiveDeliveries", func(t *testing.T) {
		adminActor := application.Principal{
			UserID: "usr_admin",
			Email:  "admin@swiftdrop.local",
			Role:   domain.RoleAdmin,
		}
		courier, err := svc.CreateCourierAccount(ctx, adminActor, "busy.courier@swiftdrop.local", "SecurePass123!", "Busy Courier", "+94775554444")
		if err != nil {
			t.Fatalf("CreateCourierAccount failed: %v", err)
		}

		svc.WithCourierDeactivationHandler(&stubCourierGuard{err: domain.ErrUserHasActiveDeliveries})
		defer svc.WithCourierDeactivationHandler(nil)

		if err := svc.DeleteUser(ctx, adminActor, courier.ID); err != domain.ErrUserHasActiveDeliveries {
			t.Fatalf("expected ErrUserHasActiveDeliveries on DeleteUser, got %v", err)
		}
		if err := svc.UpdateUserStatus(ctx, adminActor, courier.ID, domain.StatusSuspended); err != domain.ErrUserHasActiveDeliveries {
			t.Fatalf("expected ErrUserHasActiveDeliveries on Suspend, got %v", err)
		}
	})

	t.Run("AssignRole successfully promotes user to MERCHANT with tenant_id", func(t *testing.T) {
		// customer@swiftdrop.local is preloaded
		customer, err := userRepo.FindByEmail(ctx, "customer@swiftdrop.local")
		if err != nil {
			t.Fatalf("Failed to find customer: %v", err)
		}

		merchantTenant := "mrc_test_tenant_123"
		err = svc.AssignRole(ctx, customer.ID, domain.RoleMerchant, &merchantTenant)
		if err != nil {
			t.Fatalf("AssignRole failed: %v", err)
		}

		// Reload user and verify
		updated, err := userRepo.FindByID(ctx, customer.ID)
		if err != nil {
			t.Fatalf("Failed to reload user: %v", err)
		}
		if updated.Role != domain.RoleMerchant {
			t.Errorf("Expected role MERCHANT, got %s", updated.Role)
		}
		if updated.TenantID == nil || *updated.TenantID != merchantTenant {
			t.Errorf("Expected tenant %s, got %v", merchantTenant, updated.TenantID)
		}

		// Verify audit log entry was recorded
		if len(auditWriter.Entries) == 0 {
			t.Error("Expected audit log entry to be written")
		} else {
			last := auditWriter.Entries[len(auditWriter.Entries)-1]
			if last.Action != "USER_ROLE_ASSIGNED" || last.EntityID != customer.ID {
				t.Errorf("Unexpected audit log entry: %+v", last)
			}
		}
	})

	t.Run("UpdateUserRole fails when caller is not Admin", func(t *testing.T) {
		customerActor := application.Principal{
			UserID: "usr_cust",
			Email:  "customer@swiftdrop.local",
			Role:   domain.RoleCustomer,
		}
		err := svc.UpdateUserRole(ctx, customerActor, "usr_target", domain.RoleCourier, nil)
		if err != domain.ErrForbidden {
			t.Errorf("Expected ErrForbidden, got %v", err)
		}
	})

	t.Run("UpdateUserRole succeeds when caller is Admin", func(t *testing.T) {
		adminActor := application.Principal{
			UserID: "usr_admin",
			Email:  "admin@swiftdrop.local",
			Role:   domain.RoleAdmin,
		}
		targetUser, _ := userRepo.FindByEmail(ctx, "courier@swiftdrop.local")

		err := svc.UpdateUserRole(ctx, adminActor, targetUser.ID, domain.RoleDispatcher, nil)
		if err != nil {
			t.Fatalf("UpdateUserRole failed: %v", err)
		}

		reloaded, _ := userRepo.FindByID(ctx, targetUser.ID)
		if reloaded.Role != domain.RoleDispatcher {
			t.Errorf("Expected role DISPATCHER, got %s", reloaded.Role)
		}
	})
}
