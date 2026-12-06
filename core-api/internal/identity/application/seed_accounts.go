package application

import (
	"context"
	"fmt"
	"time"

	"github.com/swiftdrop/core-api/internal/identity/domain"
)

// MinSeedPasswordLength is the shortest replacement password SecureSeedAccounts accepts.
const MinSeedPasswordLength = 12

// seedAccount is one of the demo accounts created by migration
// 20261021000002_seed_mock_users (and by the in-memory mock repository).
// Their default passwords are published in that migration, so they are not secrets.
type seedAccount struct {
	email           string
	role            domain.Role
	defaultPassword string
}

var seedAccounts = []seedAccount{
	{email: "admin@swiftdrop.local", role: domain.RoleAdmin, defaultPassword: "AdminPassword123!"},
	{email: "dispatcher@swiftdrop.local", role: domain.RoleDispatcher, defaultPassword: "Dispatcher123!"},
	{email: "courier@swiftdrop.local", role: domain.RoleCourier, defaultPassword: "CourierPassword123!"},
	{email: "merchant@vendor.com", role: domain.RoleMerchant, defaultPassword: "Merchant123!"},
	{email: "customer@swiftdrop.local", role: domain.RoleCustomer, defaultPassword: "CustomerPassword123!"},
}

// ProductionAdminEmail is the only demo-seeded account kept active in production. SecureSeedAccounts
// renames the seeded admin (admin@swiftdrop.local) to this address.
const ProductionAdminEmail = "admin@swiftdrop.work"

// SeedReport says what SecureSeedAccounts did. It never contains passwords.
type SeedReport struct {
	Rotated   []domain.Role // default password replaced with the configured one
	Suspended []domain.Role // demo account blocked from signing in (not the production admin)
	Unchanged []domain.Role // admin password was already changed earlier: left alone
	Missing   []domain.Role // account does not exist
	Renamed   bool          // the seeded admin was renamed to ProductionAdminEmail
}

// SecureSeedAccounts prepares the demo accounts for production.
//
//   - The seeded admin is the only account kept. It is renamed to ProductionAdminEmail, and if it
//     still uses the published default password the password is replaced with newPasswords[ADMIN]
//     (at least MinSeedPasswordLength characters) or, with no usable replacement, the account is
//     suspended so the public default cannot log in.
//   - The dispatcher, courier, merchant and customer demo accounts are always suspended, whatever
//     their password. They are suspended, not deleted, so parcels and assignments that reference
//     them stay intact.
//
// The function is idempotent and safe to run on every start. Call it only in production; other
// environments keep the easy demo logins.
func SecureSeedAccounts(ctx context.Context, users UserRepository, hasher PasswordHasher, newPasswords map[domain.Role]string) (SeedReport, error) {
	var report SeedReport
	for _, acc := range seedAccounts {
		user, err := users.FindByEmail(ctx, acc.email)
		if acc.role == domain.RoleAdmin && (err != nil || user == nil) {
			// Already renamed on an earlier start.
			user, err = users.FindByEmail(ctx, ProductionAdminEmail)
		}
		if err != nil || user == nil {
			report.Missing = append(report.Missing, acc.role)
			continue
		}

		if acc.role != domain.RoleAdmin {
			if user.Status != domain.StatusSuspended {
				user.Status = domain.StatusSuspended
				user.UpdatedAt = time.Now().UTC()
				if err := users.Save(ctx, user); err != nil {
					return report, fmt.Errorf("secure seed accounts: suspend %s: %w", acc.role, err)
				}
			}
			report.Suspended = append(report.Suspended, acc.role)
			continue
		}

		changed := false
		if user.Email.String() != ProductionAdminEmail {
			email, emailErr := domain.NewEmail(ProductionAdminEmail)
			if emailErr != nil {
				return report, fmt.Errorf("secure seed accounts: production admin email: %w", emailErr)
			}
			user.Email = email
			report.Renamed = true
			changed = true
		}

		if !hasher.VerifyPassword(acc.defaultPassword, user.PasswordHash) {
			report.Unchanged = append(report.Unchanged, acc.role)
		} else if pw := newPasswords[acc.role]; len(pw) >= MinSeedPasswordLength {
			hash, hashErr := hasher.HashPassword(pw)
			if hashErr != nil {
				return report, fmt.Errorf("secure seed accounts: hash password for %s: %w", acc.role, hashErr)
			}
			user.PasswordHash = hash
			// Still on the public default, so any suspension was ours (an earlier start without a
			// configured password): reactivate now that a private password is set.
			user.Status = domain.StatusActive
			report.Rotated = append(report.Rotated, acc.role)
			changed = true
		} else {
			user.Status = domain.StatusSuspended
			report.Suspended = append(report.Suspended, acc.role)
			changed = true
		}

		if changed {
			user.UpdatedAt = time.Now().UTC()
			if err := users.Save(ctx, user); err != nil {
				return report, fmt.Errorf("secure seed accounts: save %s: %w", acc.role, err)
			}
		}
	}
	return report, nil
}
