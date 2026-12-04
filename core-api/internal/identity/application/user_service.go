package application

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/swiftdrop/core-api/internal/identity/domain"
)

// CourierDeactivationHandler checks/unassigns a courier's parcels before account suspension or deletion.
type CourierDeactivationHandler interface {
	HandleCourierDeactivation(ctx context.Context, courierID, actorID, reason string) error
}

// UserService manages user profile administration and role assignments.
type UserService struct {
	userRepo     UserRepository
	auditWriter  AuditWriter
	hasher       PasswordHasher
	courierGuard CourierDeactivationHandler
}

// NewUserService constructs a configured UserService.
func NewUserService(userRepo UserRepository, auditWriter AuditWriter) *UserService {
	return &UserService{
		userRepo:    userRepo,
		auditWriter: auditWriter,
	}
}

// WithPasswordHasher configures the password hasher required for administrative user creation.
func (s *UserService) WithPasswordHasher(hasher PasswordHasher) *UserService {
	s.hasher = hasher
	return s
}

// WithCourierDeactivationHandler configures pre-deactivation checks and unassignment for couriers.
func (s *UserService) WithCourierDeactivationHandler(h CourierDeactivationHandler) *UserService {
	s.courierGuard = h
	return s
}

// CreateUserCommand defines the inputs for administrative user creation.
type CreateUserCommand struct {
	Email       string
	Password    string
	DisplayName string
	Phone       string
	Role        domain.Role
	TenantID    *string
}

// CreateUser creates a new active user account with an explicit role (Admin only).
func (s *UserService) CreateUser(ctx context.Context, actor Principal, cmd CreateUserCommand) (*domain.User, error) {
	if actor.Role != domain.RoleAdmin {
		return nil, domain.ErrForbidden
	}
	return s.createAccount(ctx, actor, cmd)
}

// CreateCourierAccount creates a new active COURIER account (Admin or Dispatcher).
func (s *UserService) CreateCourierAccount(ctx context.Context, actor Principal, email, password, displayName, phone string) (*domain.User, error) {
	if actor.Role != domain.RoleAdmin && actor.Role != domain.RoleDispatcher {
		return nil, domain.ErrForbidden
	}
	return s.createAccount(ctx, actor, CreateUserCommand{
		Email:       email,
		Password:    password,
		DisplayName: displayName,
		Phone:       phone,
		Role:        domain.RoleCourier,
	})
}

func (s *UserService) createAccount(ctx context.Context, actor Principal, cmd CreateUserCommand) (*domain.User, error) {
	if s.hasher == nil {
		return nil, fmt.Errorf("password hasher is not configured")
	}

	emailVO, err := domain.NewEmail(cmd.Email)
	if err != nil {
		return nil, domain.ErrInvalidEmail
	}

	if err := domain.ValidatePlaintextPassword(cmd.Password); err != nil {
		return nil, err
	}

	displayName := strings.TrimSpace(cmd.DisplayName)
	if displayName == "" {
		return nil, fmt.Errorf("display_name is required")
	}

	phone := strings.TrimSpace(cmd.Phone)
	if phone != "" && !e164Regex.MatchString(phone) {
		return nil, domain.ErrInvalidPhone
	}

	if !domain.IsValidRole(cmd.Role) {
		return nil, domain.ErrInvalidRole
	}

	var tenantID *string
	if cmd.Role == domain.RoleMerchant {
		if cmd.TenantID == nil || strings.TrimSpace(*cmd.TenantID) == "" {
			generated := newEntityID()
			tenantID = &generated
		} else {
			trimmed := strings.TrimSpace(*cmd.TenantID)
			tenantID = &trimmed
		}
	}

	if _, err := s.userRepo.FindByEmail(ctx, emailVO.String()); err == nil {
		return nil, domain.ErrEmailAlreadyExists
	}

	passwordHash, err := s.hasher.HashPassword(cmd.Password)
	if err != nil {
		return nil, fmt.Errorf("failed to hash password: %w", err)
	}

	now := time.Now().UTC()
	newUser := domain.NewUser(
		newEntityID(),
		emailVO,
		passwordHash,
		displayName,
		phone,
		cmd.Role,
		tenantID,
		domain.StatusActive,
		now,
		now,
	)
	newUser.EmailVerified = true
	newUser.TermsAcceptedAt = &now
	if parts := strings.SplitN(displayName, " ", 2); len(parts) == 2 {
		newUser.FirstName = parts[0]
		newUser.LastName = parts[1]
	} else {
		newUser.FirstName = displayName
	}

	if err := s.userRepo.Save(ctx, newUser); err != nil {
		return nil, fmt.Errorf("failed to save user: %w", err)
	}

	if s.auditWriter != nil {
		meta := map[string]interface{}{
			"role":  string(newUser.Role),
			"email": newUser.Email.String(),
		}
		if tenantID != nil {
			meta["tenant_id"] = *tenantID
		}
		_ = s.auditWriter.WriteAuditLog(ctx, AuditEntry{
			ActorID:    actor.UserID,
			ActorRole:  string(actor.Role),
			Action:     "USER_CREATED",
			EntityType: "USER",
			EntityID:   newUser.ID,
			Metadata:   meta,
		})
	}

	return newUser, nil
}

// AssignRole directly assigns a new role and optional tenant to a user.
// Implements the RoleAssigner port interface used by Member 4 (Merchant Integration).
func (s *UserService) AssignRole(ctx context.Context, userID string, newRole domain.Role, tenantID *string) error {
	user, err := s.userRepo.FindByID(ctx, userID)
	if err != nil {
		return domain.ErrUserNotFound
	}

	if err := user.PromoteRole(newRole); err != nil {
		return err
	}

	if tenantID != nil {
		user.TenantID = tenantID
	}

	if err := s.userRepo.Save(ctx, user); err != nil {
		return fmt.Errorf("failed to save updated role: %w", err)
	}

	// Record audit trail if audit writer is available
	if s.auditWriter != nil {
		meta := map[string]interface{}{
			"new_role": string(newRole),
		}
		if tenantID != nil {
			meta["tenant_id"] = *tenantID
		}
		_ = s.auditWriter.WriteAuditLog(ctx, AuditEntry{
			ActorID:    "system_or_admin",
			ActorRole:  "SYSTEM",
			Action:     "USER_ROLE_ASSIGNED",
			EntityType: "USER",
			EntityID:   userID,
			Metadata:   meta,
		})
	}

	return nil
}

// UpdateUserRole handles administrative role change requests with actor security verification.
func (s *UserService) UpdateUserRole(ctx context.Context, actor Principal, targetUserID string, newRole domain.Role, tenantID *string) error {
	if actor.Role != domain.RoleAdmin {
		return domain.ErrForbidden
	}

	user, err := s.userRepo.FindByID(ctx, targetUserID)
	if err != nil {
		return domain.ErrUserNotFound
	}

	oldRole := user.Role
	if err := user.PromoteRole(newRole); err != nil {
		return err
	}

	if newRole == domain.RoleMerchant {
		if tenantID != nil && strings.TrimSpace(*tenantID) != "" {
			trimmed := strings.TrimSpace(*tenantID)
			user.TenantID = &trimmed
		} else if user.TenantID == nil || strings.TrimSpace(*user.TenantID) == "" {
			generated := newEntityID()
			user.TenantID = &generated
		}
	} else if tenantID != nil {
		user.TenantID = tenantID
	}

	if err := s.userRepo.Save(ctx, user); err != nil {
		return fmt.Errorf("failed to save user: %w", err)
	}

	if s.auditWriter != nil {
		meta := map[string]interface{}{
			"previous_role": string(oldRole),
			"new_role":      string(newRole),
		}
		if user.TenantID != nil {
			meta["tenant_id"] = *user.TenantID
		}
		_ = s.auditWriter.WriteAuditLog(ctx, AuditEntry{
			ActorID:    actor.UserID,
			ActorRole:  string(actor.Role),
			Action:     "USER_ROLE_UPDATED",
			EntityType: "USER",
			EntityID:   targetUserID,
			Metadata:   meta,
		})
	}

	return nil
}

// GetProfile retrieves a user aggregate by ID.
func (s *UserService) GetProfile(ctx context.Context, userID string) (*domain.User, error) {
	return s.userRepo.FindByID(ctx, userID)
}

// ListUsers retrieves paginated user records with optional role filtering (Admin only).
func (s *UserService) ListUsers(ctx context.Context, role *domain.Role, limit int, offset int) ([]*domain.User, int, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}
	return s.userRepo.ListUsers(ctx, role, limit, offset)
}

// UpdateUserStatus changes a user's account status (ACTIVE / SUSPENDED) with audit logging.
func (s *UserService) UpdateUserStatus(ctx context.Context, actor Principal, targetUserID string, newStatus domain.UserStatus) error {
	if actor.Role != domain.RoleAdmin {
		return domain.ErrForbidden
	}

	user, err := s.userRepo.FindByID(ctx, targetUserID)
	if err != nil {
		return domain.ErrUserNotFound
	}

	oldStatus := user.Status
	if newStatus == domain.StatusSuspended {
		if user.Role == domain.RoleCourier && s.courierGuard != nil {
			if err := s.courierGuard.HandleCourierDeactivation(ctx, targetUserID, actor.UserID, "Courier account suspended"); err != nil {
				return err
			}
		}
		user.Suspend()
	} else if newStatus == domain.StatusActive {
		user.Reactivate()
	} else {
		return fmt.Errorf("invalid user status: %s", newStatus)
	}

	if err := s.userRepo.Save(ctx, user); err != nil {
		return fmt.Errorf("failed to save user: %w", err)
	}

	if s.auditWriter != nil {
		_ = s.auditWriter.WriteAuditLog(ctx, AuditEntry{
			ActorID:    actor.UserID,
			ActorRole:  string(actor.Role),
			Action:     "USER_STATUS_UPDATED",
			EntityType: "USER",
			EntityID:   targetUserID,
			Metadata: map[string]interface{}{
				"previous_status": string(oldStatus),
				"new_status":      string(newStatus),
			},
		})
	}

	return nil
}

// DeleteUser soft-deletes a user account (Admin only, cannot delete own account).
func (s *UserService) DeleteUser(ctx context.Context, actor Principal, targetUserID string) error {
	if actor.Role != domain.RoleAdmin {
		return domain.ErrForbidden
	}
	if actor.UserID == targetUserID {
		return domain.ErrCannotDeleteSelf
	}

	user, err := s.userRepo.FindByID(ctx, targetUserID)
	if err != nil {
		return domain.ErrUserNotFound
	}

	if user.Role == domain.RoleCourier && s.courierGuard != nil {
		if err := s.courierGuard.HandleCourierDeactivation(ctx, targetUserID, actor.UserID, "Courier account deleted"); err != nil {
			return err
		}
	}

	user.SoftDelete()
	if err := s.userRepo.Save(ctx, user); err != nil {
		return fmt.Errorf("failed to soft-delete user: %w", err)
	}

	if s.auditWriter != nil {
		_ = s.auditWriter.WriteAuditLog(ctx, AuditEntry{
			ActorID:    actor.UserID,
			ActorRole:  string(actor.Role),
			Action:     "USER_DELETED",
			EntityType: "USER",
			EntityID:   targetUserID,
			Metadata: map[string]interface{}{
				"email": user.Email.String(),
				"role":  string(user.Role),
			},
		})
	}

	return nil
}
