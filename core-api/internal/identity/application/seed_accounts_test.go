package application_test

import (
	"context"
	"errors"
	"testing"

	"github.com/swiftdrop/core-api/internal/identity/application"
	"github.com/swiftdrop/core-api/internal/identity/domain"
	"github.com/swiftdrop/core-api/internal/identity/infrastructure"
)

// The mock repository is pre-seeded with the same 5 demo accounts and published default
// passwords as migration 20261021000002_seed_mock_users.
func seedFixture(t *testing.T) (*application.AuthService, application.UserRepository, application.PasswordHasher) {
	t.Helper()
	hasher := infrastructure.NewStandardPasswordHasher()
	repo := infrastructure.NewMockUserRepository(hasher)
	svc := application.NewAuthService(repo, infrastructure.NewMockTokenRepository(), hasher,
		infrastructure.NewJWTTokenProvider("test-secret-key-at-least-32-chars-long"))
	return svc, repo, hasher
}

func login(svc *application.AuthService, email, password string) error {
	_, err := svc.Login(context.Background(), application.LoginCommand{Email: email, Password: password})
	return err
}

const prodAdmin = application.ProductionAdminEmail

func TestSecureSeedAccounts_SuspendsDefaultsWithoutReplacement(t *testing.T) {
	svc, repo, hasher := seedFixture(t)

	report, err := application.SecureSeedAccounts(context.Background(), repo, hasher, nil)
	if err != nil {
		t.Fatalf("SecureSeedAccounts: %v", err)
	}
	if len(report.Suspended) != 5 || len(report.Rotated) != 0 || !report.Renamed {
		t.Fatalf("want 5 suspended, 0 rotated, admin renamed; got %+v", report)
	}
	if err := login(svc, prodAdmin, "AdminPassword123!"); !errors.Is(err, domain.ErrAccountSuspended) {
		t.Fatalf("published admin password must no longer log in, got err=%v", err)
	}
}

func TestSecureSeedAccounts_RotatesAndRenamesAdmin(t *testing.T) {
	svc, repo, hasher := seedFixture(t)
	const newPw = "a-private-admin-password"

	report, err := application.SecureSeedAccounts(context.Background(), repo, hasher,
		map[domain.Role]string{domain.RoleAdmin: newPw})
	if err != nil {
		t.Fatalf("SecureSeedAccounts: %v", err)
	}
	if len(report.Rotated) != 1 || report.Rotated[0] != domain.RoleAdmin || len(report.Suspended) != 4 || !report.Renamed {
		t.Fatalf("want admin rotated+renamed and 4 suspended; got %+v", report)
	}
	if err := login(svc, prodAdmin, newPw); err != nil {
		t.Fatalf("admin must log in as %s with the configured password: %v", prodAdmin, err)
	}
	if err := login(svc, prodAdmin, "AdminPassword123!"); err == nil {
		t.Fatal("published default must be rejected after rotation")
	}
	if err := login(svc, "admin@swiftdrop.local", newPw); err == nil {
		t.Fatal("old admin email must no longer exist")
	}
}

func TestSecureSeedAccounts_PasswordsForOtherRolesAreIgnored(t *testing.T) {
	svc, repo, hasher := seedFixture(t)

	report, err := application.SecureSeedAccounts(context.Background(), repo, hasher,
		map[domain.Role]string{domain.RoleCourier: "courier-private-password"})
	if err != nil {
		t.Fatalf("SecureSeedAccounts: %v", err)
	}
	if len(report.Rotated) != 0 || len(report.Suspended) != 5 {
		t.Fatalf("only the admin may be kept; got %+v", report)
	}
	if err := login(svc, "courier@swiftdrop.local", "courier-private-password"); !errors.Is(err, domain.ErrAccountSuspended) {
		t.Fatalf("courier must stay suspended, got err=%v", err)
	}
}

func TestSecureSeedAccounts_ChangedAdminPasswordKeptOthersStillSuspended(t *testing.T) {
	svc, repo, hasher := seedFixture(t)
	ctx := context.Background()

	// Simulate an operator who already changed the admin and customer passwords.
	for _, email := range []string{"admin@swiftdrop.local", "customer@swiftdrop.local"} {
		user, err := repo.FindByEmail(ctx, email)
		if err != nil {
			t.Fatalf("FindByEmail: %v", err)
		}
		hash, _ := hasher.HashPassword("already-changed-by-ops")
		user.PasswordHash = hash
		if err := repo.Save(ctx, user); err != nil {
			t.Fatalf("Save: %v", err)
		}
	}

	report, err := application.SecureSeedAccounts(ctx, repo, hasher, nil)
	if err != nil {
		t.Fatalf("SecureSeedAccounts: %v", err)
	}
	if len(report.Unchanged) != 1 || report.Unchanged[0] != domain.RoleAdmin || len(report.Suspended) != 4 {
		t.Fatalf("admin unchanged, other four suspended; got %+v", report)
	}
	if err := login(svc, prodAdmin, "already-changed-by-ops"); err != nil {
		t.Fatalf("admin with changed password must keep working under the new email: %v", err)
	}
	if err := login(svc, "customer@swiftdrop.local", "already-changed-by-ops"); !errors.Is(err, domain.ErrAccountSuspended) {
		t.Fatalf("customer demo account must be suspended even with a changed password, got err=%v", err)
	}
}

func TestSecureSeedAccounts_ReactivatesWhenPasswordAddedLater(t *testing.T) {
	svc, repo, hasher := seedFixture(t)
	ctx := context.Background()
	const newPw = "admin-private-password"

	// First start: no password configured -> suspended. Second start: password configured.
	if _, err := application.SecureSeedAccounts(ctx, repo, hasher, nil); err != nil {
		t.Fatalf("first run: %v", err)
	}
	report, err := application.SecureSeedAccounts(ctx, repo, hasher, map[domain.Role]string{domain.RoleAdmin: newPw})
	if err != nil {
		t.Fatalf("second run: %v", err)
	}
	if len(report.Rotated) != 1 {
		t.Fatalf("admin must be rotated on the second run; got %+v", report)
	}
	if err := login(svc, prodAdmin, newPw); err != nil {
		t.Fatalf("admin must be active again with the new password: %v", err)
	}
}

func TestSecureSeedAccounts_IsIdempotent(t *testing.T) {
	_, repo, hasher := seedFixture(t)
	ctx := context.Background()
	pw := map[domain.Role]string{domain.RoleAdmin: "admin-private-password"}

	if _, err := application.SecureSeedAccounts(ctx, repo, hasher, pw); err != nil {
		t.Fatalf("first run: %v", err)
	}
	report, err := application.SecureSeedAccounts(ctx, repo, hasher, pw)
	if err != nil {
		t.Fatalf("second run: %v", err)
	}
	if len(report.Rotated) != 0 || len(report.Unchanged) != 1 || len(report.Suspended) != 4 || report.Renamed || len(report.Missing) != 0 {
		t.Fatalf("second run must be a no-op; got %+v", report)
	}
}
