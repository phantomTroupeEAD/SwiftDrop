package main

import (
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"time"

	deliveryInfra "github.com/swiftdrop/core-api/internal/delivery/infrastructure"
	"github.com/swiftdrop/core-api/internal/events"
	identityapp "github.com/swiftdrop/core-api/internal/identity/application"
	identitydomain "github.com/swiftdrop/core-api/internal/identity/domain"
	"github.com/swiftdrop/core-api/internal/merchants/application"
	"github.com/swiftdrop/core-api/internal/merchants/domain"
	"github.com/swiftdrop/core-api/internal/merchants/infrastructure"
	"github.com/swiftdrop/core-api/internal/merchants/transport"
	parcelsapp "github.com/swiftdrop/core-api/internal/parcels/application"
	parcelsinfra "github.com/swiftdrop/core-api/internal/parcels/infrastructure"
	"github.com/swiftdrop/core-api/internal/platform/config"
	pricinginfra "github.com/swiftdrop/core-api/internal/pricing/infrastructure"
)

// registerMerchantsModule wires Member 04 Merchant Integration operations into the router.
// Returns an error if dependencies or cryptographic requirements fail validation.
func registerMerchantsModule(mux *http.ServeMux, db *sql.DB, tokenProv identityapp.TokenProvider, roleAssigners ...identityapp.RoleAssigner) error {
	if mux == nil {
		return errors.New("merchants: http.ServeMux is required")
	}
	if db == nil {
		return errors.New("merchants: PostgreSQL connection (*sql.DB) is required")
	}
	if tokenProv == nil {
		return errors.New("merchants: identity TokenProvider is required")
	}

	// 1. API Key Pepper Configuration
	pepperStr := os.Getenv("MERCHANT_API_KEY_PEPPER")
	if pepperStr == "" {
		if config.IsProduction() {
			return errors.New("merchants: MERCHANT_API_KEY_PEPPER is missing (required in production)")
		}
		// Local development only fallback with >= 32 bytes entropy
		pepperStr = "dev_local_testing_pepper_at_least_32_bytes_long!"
	}
	pepper := []byte(pepperStr)
	if len(pepper) < 32 {
		return errors.New("merchants: MERCHANT_API_KEY_PEPPER must be at least 32 bytes")
	}

	// 2. Webhook Secret Encryption Key (Base64-encoded 32-byte AES-256 key; hex-encoded accepted as fallback)
	encKeyB64 := os.Getenv("WEBHOOK_SECRET_ENCRYPTION_KEY")
	var encKey []byte
	if encKeyB64 == "" {
		if config.IsProduction() {
			return errors.New("merchants: WEBHOOK_SECRET_ENCRYPTION_KEY is missing (required in production)")
		}
		// 32-byte deterministic key for local development
		encKey = []byte("01234567890123456789012345678901")
	} else {
		decoded, err := base64.StdEncoding.DecodeString(encKeyB64)
		if err == nil && len(decoded) == 32 {
			encKey = decoded
		} else if len(encKeyB64) == 64 {
			// Fallback: accept 64-character hex-encoded string (32 bytes)
			if hexDecoded, hexErr := hex.DecodeString(encKeyB64); hexErr == nil && len(hexDecoded) == 32 {
				encKey = hexDecoded
			}
		}

		if len(encKey) == 0 {
			if err != nil {
				return fmt.Errorf("merchants: WEBHOOK_SECRET_ENCRYPTION_KEY must be a valid base64-encoded string: %w", err)
			}
			return fmt.Errorf("merchants: WEBHOOK_SECRET_ENCRYPTION_KEY decoded length is %d bytes, must be exactly 32 bytes (AES-256)", len(decoded))
		}
	}

	// 3. Environment-aware API key prefix
	keyEnvPrefix := domain.EnvPrefixLive
	if !config.IsProduction() {
		if env := os.Getenv("MERCHANT_KEY_ENV_PREFIX"); env != "" {
			keyEnvPrefix = env
		} else if config.IsLocal() || config.AppEnv() == "test" {
			keyEnvPrefix = domain.EnvPrefixTest
		}
	}

	// 4. Construct Member 02 Authoritative Booking Engine & Repository Adapter
	txManager := parcelsapp.NewDBTransactionManager(db)
	tariffRepo := pricinginfra.NewPostgresTariffRepository(db)
	quoteConsumer := parcelsinfra.NewPostgresQuoteConsumer(db)
	parcelRepo := parcelsinfra.NewPostgresParcelRepository(db)
	statusHistoryRepo := parcelsinfra.NewPostgresStatusHistoryRepository(db)
	outboxWriter := events.NewPostgresOutboxWriter()
	trackingGen := parcelsapp.NewCryptoTrackingNumberGenerator()
	idGen := parcelsapp.NewUUIDv7Generator()
	clock := parcelsapp.NewSystemClock()
	idempotencyRepo := parcelsinfra.NewPostgresIdempotencyRepository(db)

	bookUC, err := parcelsapp.NewBookParcelUseCase(
		txManager,
		quoteConsumer,
		parcelRepo,
		statusHistoryRepo,
		outboxWriter,
		trackingGen,
		idGen,
		clock,
	)
	if err != nil {
		return fmt.Errorf("merchants: initialize book parcel use case: %w", err)
	}
	bookUC = bookUC.WithIdempotency(idempotencyRepo, parcelsapp.DefaultIdempotencyTTL)

	merchantUC, err := parcelsapp.NewBookMerchantParcelUseCase(
		txManager,
		tariffRepo,
		quoteConsumer,
		bookUC,
		idGen,
		clock,
	)
	if err != nil {
		return fmt.Errorf("merchants: initialize merchant booking use case: %w", err)
	}
	merchantUC = merchantUC.WithIdempotency(idempotencyRepo, parcelsapp.DefaultIdempotencyTTL)

	bookingAdapter := infrastructure.NewParcelsBookingAdapter(merchantUC, parcelRepo).
		WithDeliverySummaryReader(parcelsinfra.NewPostgresDeliverySummaryReader(db))
	if storageClient, sErr := deliveryInfra.NewStorageClientFromEnv(); sErr == nil {
		if proofReader, ok := storageClient.(parcelsapp.ProofObjectReader); ok {
			bookingAdapter.WithProofObjectReader(proofReader)
		}
	} else if localClient, lErr := deliveryInfra.NewLocalStorageClient("./data/proofs", "/api/v1/deliveries/proofs"); lErr == nil {
		bookingAdapter.WithProofObjectReader(localClient)
	}

	// 5. Application Service construction
	var roleAssigner application.RoleAssigner = infrastructure.RoleAssigner{}
	if len(roleAssigners) > 0 && roleAssigners[0] != nil {
		roleAssigner = &roleAssignerAdapter{assigner: roleAssigners[0]}
	}

	var allowedPrivate []string
	if !config.IsProduction() {
		allowedPrivate = []string{"localhost", "127.0.0.1"}
	}

	svc := application.NewService(application.Deps{
		Tx:        &sqlTxRunner{db: db},
		Merchants: infrastructure.MerchantRepo{},
		Creds:     infrastructure.CredentialRepo{},
		Hooks:     infrastructure.WebhookRepo{},
		Audit:     infrastructure.AuditWriter{},
		Roles:     roleAssigner,
		KeyGen:    infrastructure.KeyGenerator{},
		Hasher:    infrastructure.Hasher{Peppers: map[int][]byte{1: pepper}, Current: 1},
		Cipher:    infrastructure.Cipher{Key: encKey, Version: 1},
		Resolver:  infrastructure.Resolver{},
		Booking:   bookingAdapter,
		Observer:  noopObserver{},
		Now:       time.Now,
	}, application.Config{
		KeyEnvPrefix:        keyEnvPrefix,
		MaxActiveKeys:       5,
		MaxWebhooks:         10,
		AllowHTTP:           !config.IsProduction(),
		AllowedPrivateHosts: allowedPrivate,
	})

	h := &transport.Handler{
		Svc:      svc,
		Verifier: &jwtVerifierAdapter{prov: tokenProv},
		Log:      slog.Default(),
	}
	h.Register(mux)
	return nil
}

// sqlTxRunner wraps *sql.DB to satisfy application.TxRunner.
type sqlTxRunner struct {
	db *sql.DB
}

func (r *sqlTxRunner) WithinTx(ctx context.Context, fn func(context.Context, application.Querier) error) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	if err := fn(ctx, tx); err != nil {
		_ = tx.Rollback()
		return err
	}
	return tx.Commit()
}

func (r *sqlTxRunner) Reader() application.Querier {
	return r.db
}

// jwtVerifierAdapter adapts Member 1's TokenProvider to transport.TokenVerifier.
type jwtVerifierAdapter struct {
	prov identityapp.TokenProvider
}

func (a *jwtVerifierAdapter) Verify(token string) (transport.Claims, error) {
	principal, err := a.prov.ValidateAccessToken(token)
	if err != nil {
		return transport.Claims{}, err
	}
	tenantID := ""
	if principal.TenantID != nil {
		tenantID = *principal.TenantID
	}
	return transport.Claims{
		Sub:      principal.UserID,
		Role:     string(principal.Role),
		TenantID: tenantID,
	}, nil
}

// noopObserver satisfies application.Observer.
type noopObserver struct{}

func (noopObserver) AuthResult(_ string)    {}
func (noopObserver) SSRFBlocked()           {}
func (noopObserver) StatusChanged(_ string) {}

// roleAssignerAdapter adapts Member 1's RoleAssigner to Member 4's application.RoleAssigner.
type roleAssignerAdapter struct {
	assigner identityapp.RoleAssigner
}

func (a *roleAssignerAdapter) GrantMerchantRole(ctx context.Context, _ application.Querier, userID, merchantID string) error {
	if a.assigner == nil {
		return nil
	}
	return a.assigner.AssignRole(ctx, userID, identitydomain.RoleMerchant, &merchantID)
}

func (a *roleAssignerAdapter) RevokeMerchantRole(ctx context.Context, _ application.Querier, userID string) error {
	if a.assigner == nil {
		return nil
	}
	type revoker interface {
		RevokeMerchantRole(ctx context.Context, userID string) error
	}
	if r, ok := any(a.assigner).(revoker); ok {
		return r.RevokeMerchantRole(ctx, userID)
	}
	return a.assigner.AssignRole(ctx, userID, identitydomain.RoleCustomer, nil)
}
