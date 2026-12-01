package application

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/swiftdrop/core-api/internal/events"
	"github.com/swiftdrop/core-api/internal/parcels/domain"
)

// BookParcelUseCase orchestrates parcel booking, atomic quote acceptance,
// tracking number generation, aggregate persistence, status audit logging,
// transactional outbox event publication, and optional request idempotency in one atomic database transaction.
type BookParcelUseCase struct {
	txManager         TransactionManager
	quoteConsumer     QuoteConsumer
	parcelRepo        ParcelRepository
	statusHistoryRepo StatusHistoryRepository
	outboxWriter      events.OutboxWriter
	idempotencyStore  IdempotencyStore
	idempotencyTTL    time.Duration
	trackingGen       TrackingNumberGenerator
	idGen             IDGenerator
	clock             Clock
}

// NewBookParcelUseCase constructs a new BookParcelUseCase.
func NewBookParcelUseCase(
	txManager TransactionManager,
	quoteConsumer QuoteConsumer,
	parcelRepo ParcelRepository,
	statusHistoryRepo StatusHistoryRepository,
	outboxWriter events.OutboxWriter,
	trackingGen TrackingNumberGenerator,
	idGen IDGenerator,
	clock Clock,
) (*BookParcelUseCase, error) {
	if txManager == nil {
		return nil, errors.New("book parcel: nil transaction manager")
	}
	if quoteConsumer == nil {
		return nil, errors.New("book parcel: nil quote consumer")
	}
	if parcelRepo == nil {
		return nil, errors.New("book parcel: nil parcel repository")
	}
	if statusHistoryRepo == nil {
		return nil, errors.New("book parcel: nil status history repository")
	}
	if outboxWriter == nil {
		return nil, errors.New("book parcel: nil outbox writer")
	}
	if trackingGen == nil {
		trackingGen = NewCryptoTrackingNumberGenerator()
	}
	if idGen == nil {
		idGen = NewUUIDv7Generator()
	}
	if clock == nil {
		clock = NewSystemClock()
	}

	return &BookParcelUseCase{
		txManager:         txManager,
		quoteConsumer:     quoteConsumer,
		parcelRepo:        parcelRepo,
		statusHistoryRepo: statusHistoryRepo,
		outboxWriter:      outboxWriter,
		idempotencyTTL:    DefaultIdempotencyTTL,
		trackingGen:       trackingGen,
		idGen:             idGen,
		clock:             clock,
	}, nil
}

// WithIdempotency configures persistent request idempotency for BookParcelUseCase.
// When ttl <= 0, DefaultIdempotencyTTL (24 hours) is used.
func (uc *BookParcelUseCase) WithIdempotency(store IdempotencyStore, ttl time.Duration) *BookParcelUseCase {
	uc.idempotencyStore = store
	if ttl > 0 {
		uc.idempotencyTTL = ttl
	} else {
		uc.idempotencyTTL = DefaultIdempotencyTTL
	}
	return uc
}

// Execute processes a parcel booking command.
func (uc *BookParcelUseCase) Execute(ctx context.Context, cmd BookParcelCommand) (BookParcelResult, error) {
	// 1. Basic command input and ownership validation.
	if strings.TrimSpace(cmd.QuoteID) == "" {
		return BookParcelResult{}, domain.ErrInvalidQuoteID
	}
	senderID, merchantID, err := normalizeBookingOwners(cmd.SenderID, cmd.MerchantID)
	if err != nil {
		return BookParcelResult{}, err
	}
	idemInput, err := uc.validateIdempotencyCommand(cmd.Idempotency, senderID, merchantID)
	if err != nil {
		return BookParcelResult{}, err
	}
	actorID, actorType, actorRole, err := resolveBookingActor(senderID, merchantID, cmd.ActorType)
	if err != nil {
		return BookParcelResult{}, err
	}
	if strings.TrimSpace(cmd.RecipientName) == "" || strings.TrimSpace(cmd.RecipientPhone) == "" {
		return BookParcelResult{}, domain.ErrInvalidRecipient
	}

	// 2. Physical dimensions and weight validation.
	dim, err := domain.NewDimensions(cmd.Dimensions.LengthCm, cmd.Dimensions.WidthCm, cmd.Dimensions.HeightCm)
	if err != nil {
		return BookParcelResult{}, err
	}

	// Volumetric weight: (L * W * H) / 5000 cm3/kg
	volumetricKg := (cmd.Dimensions.LengthCm * cmd.Dimensions.WidthCm * cmd.Dimensions.HeightCm) / 5000.0
	chargeableKg := math.Max(cmd.WeightKg, volumetricKg)

	weight, err := domain.NewWeight(cmd.WeightKg, volumetricKg, chargeableKg)
	if err != nil {
		return BookParcelResult{}, err
	}

	// 3. Addresses validation (including instructions, coordinates, and ZONE_* format).
	pickupAddr, err := domain.NewAddress(
		cmd.PickupAddress.ContactName,
		cmd.PickupAddress.ContactPhone,
		cmd.PickupAddress.StreetLine1,
		cmd.PickupAddress.StreetLine2,
		cmd.PickupAddress.City,
		cmd.PickupAddress.PostalCode,
		cmd.PickupAddress.ZoneID,
		cmd.PickupAddress.Instructions,
	)
	if err == nil {
		pickupAddr, err = pickupAddr.WithCoordinates(cmd.PickupAddress.Latitude, cmd.PickupAddress.Longitude)
	}
	if err != nil {
		return BookParcelResult{}, fmt.Errorf("pickup address: %w", err)
	}

	dropoffAddr, err := domain.NewAddress(
		cmd.DropoffAddress.ContactName,
		cmd.DropoffAddress.ContactPhone,
		cmd.DropoffAddress.StreetLine1,
		cmd.DropoffAddress.StreetLine2,
		cmd.DropoffAddress.City,
		cmd.DropoffAddress.PostalCode,
		cmd.DropoffAddress.ZoneID,
		cmd.DropoffAddress.Instructions,
	)
	if err == nil {
		dropoffAddr, err = dropoffAddr.WithCoordinates(cmd.DropoffAddress.Latitude, cmd.DropoffAddress.Longitude)
	}
	if err != nil {
		return BookParcelResult{}, fmt.Errorf("dropoff address: %w", err)
	}

	now := uc.clock.Now().UTC()
	var result BookParcelResult

	// 4. Execute atomic transaction encompassing:
	//    0) Idempotency lock + lookup BEFORE quote consumption (if enabled)
	//    a) Atomic quote consumption and ownership verification
	//    b) Verification of route & weight invariants against the quote
	//    c) Tracking number allocation with bounded collision retry
	//    d) Parcel aggregate construction & persistence
	//    e) Initial CREATED status-history audit record persistence
	//    f) Transactional outbox event publication
	//    g) Idempotency response snapshot persistence
	err = uc.txManager.WithTx(ctx, func(tx *sql.Tx) error {
		if idemInput != nil {
			replayed, hit, err := uc.checkIdempotencyReplay(ctx, tx, *idemInput, now)
			if err != nil {
				return err
			}
			if hit {
				result = replayed
				return nil
			}
		}

		// a. Atomic quote consumption
		quote, err := uc.quoteConsumer.ConsumeQuote(ctx, tx, cmd.QuoteID, now)
		if err != nil {
			return err
		}

		// a2. Verify quote belongs to the requesting customer/merchant context
		if err := verifyQuoteOwnership(senderID, merchantID, actorType, quote); err != nil {
			return err
		}

		// b. Verify route matches quote
		if pickupAddr.ZoneID != quote.OriginZoneID || dropoffAddr.ZoneID != quote.DestinationZoneID {
			return fmt.Errorf("%w: pickup zone (%s) and dropoff zone (%s) do not match quote origin (%s) and destination (%s)",
				ErrQuoteZoneMismatch, pickupAddr.ZoneID, dropoffAddr.ZoneID, quote.OriginZoneID, quote.DestinationZoneID)
		}

		// c. Verify chargeable weight matches quote
		if math.Abs(weight.ChargeableKg-quote.ChargeableWeightKg) > 1e-4 {
			return fmt.Errorf("%w: calculated chargeable weight (%.2f kg) does not match quote (%.2f kg)",
				ErrQuoteWeightMismatch, weight.ChargeableKg, quote.ChargeableWeightKg)
		}

		// f. Construct immutable delivery fee and SLA tier from quote snapshot
		fee, err := domain.NewMoney(quote.FeeCents, quote.Currency)
		if err != nil {
			return fmt.Errorf("corrupt quote delivery fee: %w", err)
		}
		serviceLevel := domain.ServiceLevel(quote.ServiceLevel)

		res, err := uc.persistParcelBookingTx(ctx, tx, persistParcelBookingParams{
			Now:                 now,
			SenderID:            senderID,
			MerchantID:          merchantID,
			ActorID:             actorID,
			ActorType:           actorType,
			ActorRole:           actorRole,
			RecipientName:       cmd.RecipientName,
			RecipientPhone:      cmd.RecipientPhone,
			QuoteID:             quote.QuoteID,
			PricingRuleID:       quote.TariffID,
			PricingRuleVersion:  quote.TariffVersion,
			DeliveryFee:         fee,
			OriginZoneID:        quote.OriginZoneID,
			DestinationZoneID:   quote.DestinationZoneID,
			ServiceLevel:        serviceLevel,
			Weight:              weight,
			Dimensions:          dim,
			PickupAddress:       pickupAddr,
			DropoffAddress:      dropoffAddr,
			ItemDescription:     cmd.ItemDescription,
			SpecialInstructions: cmd.SpecialInstructions,
			CorrelationID:       cmd.CorrelationID,
			IdemInput:           idemInput,
		})
		if err != nil {
			return err
		}

		result = res
		return nil
	})

	if err != nil {
		return BookParcelResult{}, err
	}

	return result, nil
}

// persistParcelBookingParams encapsulates all validated inputs required to build and persist
// a parcel, its initial status history entry, its outbox event, and its idempotency record
// within an active database transaction.
type persistParcelBookingParams struct {
	Now                 time.Time
	SenderID            *string
	MerchantID          *string
	ActorID             *string
	ActorType           domain.ActorType
	ActorRole           string
	RecipientName       string
	RecipientPhone      string
	QuoteID             string
	PricingRuleID       string
	PricingRuleVersion  int
	DeliveryFee         domain.Money
	OriginZoneID        string
	DestinationZoneID   string
	ServiceLevel        domain.ServiceLevel
	Weight              domain.Weight
	Dimensions          domain.Dimensions
	PickupAddress       domain.Address
	DropoffAddress      domain.Address
	ItemDescription     string
	SpecialInstructions string
	CorrelationID       string
	IdemInput           *IdempotencyInput
}

// persistParcelBookingTx executes the common transactional parcel persistence pipeline:
// tracking number allocation, aggregate creation, parcel persistence, status history audit logging,
// transactional outbox event publication, and idempotency snapshot recording.
func (uc *BookParcelUseCase) persistParcelBookingTx(
	ctx context.Context,
	tx *sql.Tx,
	params persistParcelBookingParams,
) (BookParcelResult, error) {
	// d. Generate unique tracking number with bounded retries
	const maxRetries = 3
	var trackingNumber domain.TrackingNumber
	for i := 0; i < maxRetries; i++ {
		candidate, err := uc.trackingGen.Generate(ctx, params.Now)
		if err != nil {
			return BookParcelResult{}, fmt.Errorf("failed to generate tracking number: %w", err)
		}

		exists, err := uc.parcelRepo.ExistsTrackingNumber(ctx, tx, candidate)
		if err != nil {
			return BookParcelResult{}, fmt.Errorf("failed to check tracking number uniqueness: %w", err)
		}

		if !exists {
			trackingNumber = candidate
			break
		}
	}

	if trackingNumber == "" {
		return BookParcelResult{}, ErrTrackingNumberCollision
	}

	// e. Generate Parcel UUID
	parcelID, err := uc.idGen.GenerateID()
	if err != nil {
		return BookParcelResult{}, fmt.Errorf("failed to generate parcel id: %w", err)
	}

	// g. Create Parcel aggregate root
	parcel, err := domain.NewParcel(domain.CreateParcelParams{
		ID:                  parcelID,
		TrackingNumber:      trackingNumber,
		SenderID:            params.SenderID,
		MerchantID:          params.MerchantID,
		RecipientName:       params.RecipientName,
		RecipientPhone:      params.RecipientPhone,
		QuoteID:             params.QuoteID,
		PricingRuleID:       params.PricingRuleID,
		PricingRuleVersion:  params.PricingRuleVersion,
		DeliveryFee:         params.DeliveryFee,
		OriginZoneID:        params.OriginZoneID,
		DestinationZoneID:   params.DestinationZoneID,
		ServiceLevel:        params.ServiceLevel,
		Weight:              params.Weight,
		Dimensions:          params.Dimensions,
		PickupAddress:       params.PickupAddress,
		DropoffAddress:      params.DropoffAddress,
		ItemDescription:     params.ItemDescription,
		SpecialInstructions: params.SpecialInstructions,
		CreatedAt:           params.Now,
	})
	if err != nil {
		return BookParcelResult{}, fmt.Errorf("failed to construct parcel aggregate: %w", err)
	}

	// h. Persist parcel
	if err := uc.parcelRepo.Save(ctx, tx, parcel); err != nil {
		return BookParcelResult{}, fmt.Errorf("failed to persist parcel: %w", err)
	}

	// i. Create and persist initial CREATED status-history entry
	historyID, err := uc.idGen.GenerateID()
	if err != nil {
		return BookParcelResult{}, fmt.Errorf("failed to generate status history id: %w", err)
	}

	historyEntry, err := domain.NewStatusHistoryEntry(
		historyID,
		parcel.ID,
		nil, // fromStatus is nil for initial booking creation
		domain.StatusCreated,
		params.ActorID,
		params.ActorType,
		params.ActorRole,
		"Initial parcel booking",
		params.Now,
		0,
	)
	if err != nil {
		return BookParcelResult{}, fmt.Errorf("failed to construct status history entry: %w", err)
	}

	if err := uc.statusHistoryRepo.Save(ctx, tx, historyEntry); err != nil {
		return BookParcelResult{}, fmt.Errorf("failed to persist status history entry: %w", err)
	}

	// j. Publish parcel.booked.v1 event to transactional outbox
	payload := ParcelBookedPayload{
		ParcelID:            parcel.ID,
		TrackingNumber:      parcel.TrackingNumber.String(),
		SenderID:            parcel.SenderID,
		MerchantID:          parcel.MerchantID,
		RecipientName:       parcel.RecipientName,
		RecipientPhone:      parcel.RecipientPhone,
		QuoteID:             parcel.QuoteID,
		PricingRuleID:       parcel.PricingRuleID,
		PricingRuleVersion:  parcel.PricingRuleVersion,
		DeliveryFeeCents:    parcel.DeliveryFee.Amount,
		Currency:            parcel.DeliveryFee.Currency,
		OriginZoneID:        parcel.OriginZoneID,
		DestinationZoneID:   parcel.DestinationZoneID,
		ServiceLevel:        string(parcel.ServiceLevel),
		ActualWeightKg:      parcel.Weight.ActualKg,
		ChargeableWeightKg:  parcel.Weight.ChargeableKg,
		ItemDescription:     parcel.ItemDescription,
		SpecialInstructions: parcel.SpecialInstructions,
		Status:              string(parcel.Status),
		CreatedAt:           parcel.CreatedAt,
	}

	corrID := strings.TrimSpace(params.CorrelationID)
	if corrID == "" {
		corrID = parcel.ID
	}

	envelope, err := events.NewEnvelope(
		events.ParcelBookedV1,
		"parcel",
		parcel.ID,
		parcel.Version,
		corrID,
		"core-api.parcels",
		payload,
	)
	if err != nil {
		return BookParcelResult{}, fmt.Errorf("failed to build outbox envelope: %w", err)
	}

	if err := uc.outboxWriter.Write(ctx, tx, envelope); err != nil {
		return BookParcelResult{}, fmt.Errorf("failed to write outbox event: %w", err)
	}

	result := BookParcelResult{
		Parcel:        parcel,
		StatusHistory: historyEntry,
	}

	if params.IdemInput != nil {
		rec, err := uc.persistIdempotencyRecord(ctx, tx, *params.IdemInput, result, params.Now)
		if err != nil {
			return BookParcelResult{}, err
		}
		result.Idempotency = &rec
	}

	return result, nil
}

func (uc *BookParcelUseCase) validateIdempotencyCommand(in *IdempotencyInput, senderID, merchantID *string) (*IdempotencyInput, error) {
	if in == nil {
		return nil, nil
	}
	if uc.idempotencyStore == nil {
		return nil, ErrNilIdempotencyStore
	}
	norm, err := in.Normalize()
	if err != nil {
		return nil, err
	}
	if err := verifyCallerScopeMatchesOwners(norm.CallerScope, senderID, merchantID); err != nil {
		return nil, err
	}
	return &norm, nil
}

func (uc *BookParcelUseCase) checkIdempotencyReplay(
	ctx context.Context,
	tx *sql.Tx,
	idem IdempotencyInput,
	now time.Time,
) (BookParcelResult, bool, error) {
	if err := uc.idempotencyStore.AcquireLock(ctx, tx, idem.Key, idem.CallerScope); err != nil {
		return BookParcelResult{}, false, fmt.Errorf("acquire idempotency lock: %w", err)
	}

	existing, found, err := uc.idempotencyStore.Find(ctx, tx, idem.Key, idem.CallerScope)
	if err != nil {
		return BookParcelResult{}, false, fmt.Errorf("lookup idempotency record: %w", err)
	}
	if !found || existing.IsExpired(now) {
		return BookParcelResult{}, false, nil
	}

	if existing.RequestHash != idem.RequestHash || existing.Operation != idem.Operation {
		return BookParcelResult{}, false, ErrIdempotencyPayloadMismatch
	}

	replayed, err := decodeBookParcelSnapshot(existing.ResponseBody)
	if err != nil {
		return BookParcelResult{}, false, err
	}
	replayed.Replayed = true
	replayed.Idempotency = &existing
	return replayed, true, nil
}

func (uc *BookParcelUseCase) persistIdempotencyRecord(
	ctx context.Context,
	tx *sql.Tx,
	idem IdempotencyInput,
	result BookParcelResult,
	now time.Time,
) (IdempotencyRecord, error) {
	body, err := encodeBookParcelSnapshot(result)
	if err != nil {
		return IdempotencyRecord{}, err
	}

	ttl := uc.idempotencyTTL
	if ttl <= 0 {
		ttl = DefaultIdempotencyTTL
	}

	parcelID := result.Parcel.ID
	record := IdempotencyRecord{
		Key:               idem.Key,
		CallerScope:       idem.CallerScope,
		Operation:         idem.Operation,
		RequestHash:       idem.RequestHash,
		ResponseStatus:    defaultBookingResponseStatus,
		ResponseBody:      body,
		CreatedResourceID: &parcelID,
		CreatedAt:         now,
		ExpiresAt:         now.Add(ttl),
	}

	if err := uc.idempotencyStore.Save(ctx, tx, record); err != nil {
		return IdempotencyRecord{}, fmt.Errorf("save idempotency record: %w", err)
	}

	return record, nil
}

func normalizeOptionalID(id *string, invalidErr error) (*string, error) {
	if id == nil {
		return nil, nil
	}
	trimmed := strings.TrimSpace(*id)
	if trimmed == "" {
		return nil, invalidErr
	}
	return &trimmed, nil
}

func normalizeBookingOwners(senderID, merchantID *string) (*string, *string, error) {
	normSender, err := normalizeOptionalID(senderID, domain.ErrInvalidSenderID)
	if err != nil {
		return nil, nil, err
	}
	normMerchant, err := normalizeOptionalID(merchantID, domain.ErrInvalidMerchantID)
	if err != nil {
		return nil, nil, err
	}
	if normSender == nil && normMerchant == nil {
		return nil, nil, domain.ErrInvalidOwner
	}
	return normSender, normMerchant, nil
}

func resolveBookingActor(senderID, merchantID *string, requestedType domain.ActorType) (*string, domain.ActorType, string, error) {
	var (
		actorID   *string
		actorType domain.ActorType
		actorRole string
	)

	if requestedType == "" {
		if senderID != nil {
			actorType = domain.ActorTypeUser
			actorID = senderID
			actorRole = "CUSTOMER"
			if merchantID != nil {
				actorRole = "MERCHANT"
			}
		} else {
			actorType = domain.ActorTypeMerchantAPI
			actorID = merchantID
			actorRole = "MERCHANT"
		}
	} else {
		if err := requestedType.Validate(); err != nil {
			return nil, "", "", err
		}
		switch requestedType {
		case domain.ActorTypeSystem:
			return nil, "", "", fmt.Errorf("%w: parcel booking cannot use SYSTEM actor type", domain.ErrInvalidActorType)
		case domain.ActorTypeUser:
			if senderID == nil {
				return nil, "", "", fmt.Errorf("%w: USER booking requires sender_id", domain.ErrInvalidSenderID)
			}
			actorType = domain.ActorTypeUser
			actorID = senderID
			actorRole = "CUSTOMER"
			if merchantID != nil {
				actorRole = "MERCHANT"
			}
		case domain.ActorTypeMerchantAPI:
			if merchantID == nil {
				return nil, "", "", fmt.Errorf("%w: MERCHANT_API booking requires merchant_id", domain.ErrInvalidMerchantID)
			}
			actorType = domain.ActorTypeMerchantAPI
			actorID = merchantID
			actorRole = "MERCHANT"
		}
	}

	if actorID != nil && strings.EqualFold(*actorID, string(domain.ActorTypeSystem)) {
		return nil, "", "", fmt.Errorf("%w: literal %q is not a valid actor_id", domain.ErrInvalidActorID, *actorID)
	}

	return actorID, actorType, actorRole, nil
}

func verifyQuoteOwnership(
	senderID, merchantID *string,
	actorType domain.ActorType,
	quote AcceptedQuoteSnapshot,
) error {
	quoteRequester, err := normalizeOptionalID(quote.RequesterID, ErrQuoteOwnershipMismatch)
	if err != nil {
		return fmt.Errorf("%w: quote contains blank requester_id", err)
	}
	quoteMerchant, err := normalizeOptionalID(quote.MerchantID, ErrQuoteOwnershipMismatch)
	if err != nil {
		return fmt.Errorf("%w: quote contains blank merchant_id", err)
	}
	if quoteRequester == nil && quoteMerchant == nil {
		return fmt.Errorf("%w: quote snapshot is missing ownership metadata", ErrQuoteOwnershipMismatch)
	}

	switch actorType {
	case domain.ActorTypeMerchantAPI:
		if merchantID == nil || quoteMerchant == nil || *quoteMerchant != *merchantID {
			return fmt.Errorf("%w: quote does not belong to requesting merchant", ErrQuoteOwnershipMismatch)
		}
		if senderID != nil && quoteRequester != nil && *quoteRequester != *senderID {
			return fmt.Errorf("%w: quote requester does not match booking sender", ErrQuoteOwnershipMismatch)
		}
		return nil

	case domain.ActorTypeUser:
		if merchantID == nil {
			if quoteMerchant != nil {
				return fmt.Errorf("%w: merchant-scoped quote cannot be booked without matching merchant", ErrQuoteOwnershipMismatch)
			}
			if senderID == nil || quoteRequester == nil || *quoteRequester != *senderID {
				return fmt.Errorf("%w: quote does not belong to requesting customer", ErrQuoteOwnershipMismatch)
			}
			return nil
		}

		if quoteMerchant == nil || *quoteMerchant != *merchantID {
			return fmt.Errorf("%w: quote does not belong to requesting merchant", ErrQuoteOwnershipMismatch)
		}
		if quoteRequester != nil && (senderID == nil || *quoteRequester != *senderID) {
			return fmt.Errorf("%w: quote requester does not match requesting user", ErrQuoteOwnershipMismatch)
		}
		return nil

	default:
		return ErrQuoteOwnershipMismatch
	}
}
