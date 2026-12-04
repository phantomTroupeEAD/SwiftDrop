package transport

import (
	"time"

	"github.com/swiftdrop/core-api/internal/identity/domain"
)

// UserDTO models user data exposed in authentication and registration responses.
type UserDTO struct {
	ID            string            `json:"id"`
	Email         string            `json:"email"`
	FirstName     string            `json:"first_name,omitempty"`
	LastName      string            `json:"last_name,omitempty"`
	DisplayName   string            `json:"display_name,omitempty"`
	Phone         string            `json:"phone,omitempty"`
	Role          domain.Role       `json:"role"`
	TenantID      *string           `json:"tenant_id"`
	Status        domain.UserStatus `json:"status"`
	EmailVerified bool              `json:"email_verified"`
	RequiresPhone bool              `json:"requires_phone"`
	CreatedAt     string            `json:"created_at,omitempty"`
}

// toUserDTO converts a domain.User aggregate into a transport-safe DTO.
func toUserDTO(u *domain.User) UserDTO {
	return UserDTO{
		ID:            u.ID,
		Email:         u.Email.String(),
		FirstName:     u.FirstName,
		LastName:      u.LastName,
		DisplayName:   u.DisplayName,
		Phone:         u.Phone,
		Role:          u.Role,
		TenantID:      u.TenantID,
		Status:        u.Status,
		EmailVerified: u.EmailVerified,
		RequiresPhone: u.RequiresPhone(),
		CreatedAt:     u.CreatedAt.UTC().Format(time.RFC3339),
	}
}

// LoginDataDTO contains the token and user payload returned on successful login.
type LoginDataDTO struct {
	AccessToken string  `json:"access_token"`
	TokenType   string  `json:"token_type"`
	ExpiresIn   int     `json:"expires_in"`
	User        UserDTO `json:"user"`
}

// GoogleLoginDataDTO contains the token, user payload, and onboarding flags returned on Google Sign-In.
type GoogleLoginDataDTO struct {
	AccessToken   string  `json:"access_token"`
	TokenType     string  `json:"token_type"`
	ExpiresIn     int     `json:"expires_in"`
	User          UserDTO `json:"user"`
	IsNewUser     bool    `json:"is_new_user"`
	RequiresPhone bool    `json:"requires_phone"`
}

// RegisterDataDTO is the response body returned after successful account creation.
type RegisterDataDTO struct {
	AccessToken string  `json:"access_token"`
	TokenType   string  `json:"token_type"`
	ExpiresIn   int     `json:"expires_in"`
	User        UserDTO `json:"user"`
	IsNewUser   bool    `json:"is_new_user"`
}

// OTPDataDTO is returned after a registration OTP is dispatched.
type OTPDataDTO struct {
	Message         string `json:"message"`
	Email           string `json:"email"`
	ExpiresIn       int    `json:"expires_in"`
	CooldownSeconds int    `json:"cooldown_seconds"`
}

// VerifyOTPDataDTO is returned when a registration code is correct. The code stays valid
// until it expires and must still be sent with POST /api/v1/auth/register.
type VerifyOTPDataDTO struct {
	Message  string `json:"message"`
	Email    string `json:"email"`
	Verified bool   `json:"verified"`
}

// MessageDataDTO is a generic message response payload.
type MessageDataDTO struct {
	Message string `json:"message"`
}

// UserProfileResponse wraps UserDTO in a data envelope.
type UserProfileResponse struct {
	Data UserDTO `json:"data"`
}

// UserListResponse defines paginated user directory results.
type UserListResponse struct {
	Items  []UserDTO `json:"items"`
	Total  int       `json:"total"`
	Limit  int       `json:"limit"`
	Offset int       `json:"offset"`
}

// UserListEnvelope wraps UserListResponse.
type UserListEnvelope struct {
	Data UserListResponse `json:"data"`
}

// LoginResponse wraps LoginDataDTO.
type LoginResponse struct {
	Data LoginDataDTO `json:"data"`
}

// GoogleLoginResponse wraps GoogleLoginDataDTO.
type GoogleLoginResponse struct {
	Data GoogleLoginDataDTO `json:"data"`
}

// RegisterResponse wraps RegisterDataDTO.
type RegisterResponse struct {
	Data RegisterDataDTO `json:"data"`
}

// OTPResponse wraps OTPDataDTO.
type OTPResponse struct {
	Data OTPDataDTO `json:"data"`
}

// VerifyOTPResponse wraps VerifyOTPDataDTO.
type VerifyOTPResponse struct {
	Data VerifyOTPDataDTO `json:"data"`
}

// MessageResponse wraps MessageDataDTO.
type MessageResponse struct {
	Data MessageDataDTO `json:"data"`
}

// SingleDataEnvelope wraps successful responses per SwiftDrop API conventions.
type SingleDataEnvelope struct {
	Data interface{} `json:"data"`
}

// ErrorDetail describes a specific validation problem.
type ErrorDetail struct {
	Field string `json:"field,omitempty"`
	Issue string `json:"issue"`
}

// ErrorEnvelopeBody defines the standard structured error envelope per api-conventions.md.
type ErrorEnvelopeBody struct {
	Code          string        `json:"code"`
	Message       string        `json:"message"`
	CorrelationID string        `json:"correlation_id,omitempty"`
	Timestamp     string        `json:"timestamp"`
	Details       []ErrorDetail `json:"details,omitempty"`
}

// ErrorEnvelope wraps an ErrorEnvelopeBody.
type ErrorEnvelope struct {
	Error ErrorEnvelopeBody `json:"error"`
}

// NewErrorEnvelope creates a structured error payload.
func NewErrorEnvelope(code, message string, details ...ErrorDetail) ErrorEnvelope {
	return ErrorEnvelope{
		Error: ErrorEnvelopeBody{
			Code:      code,
			Message:   message,
			Timestamp: time.Now().UTC().Format(time.RFC3339),
			Details:   details,
		},
	}
}
