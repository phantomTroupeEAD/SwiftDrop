package consumer

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
	"github.com/swiftdrop/messaging/internal/idempotency"
	"github.com/swiftdrop/messaging/internal/relay"
)

func TestInAppNotificationHandler_ParcelBooked(t *testing.T) {
	repo := newMockDeliveryRepo()
	idemp := idempotency.NewMemoryStore()
	handler := NewInAppNotificationHandler(repo, idemp, nil)

	senderID := "user-cust-123"
	payload, _ := json.Marshal(InAppNotificationPayload{
		ParcelID:       "parcel-abc-001",
		TrackingNumber: "SD-20261120-ABC123",
		SenderID:       &senderID,
		Status:         "CREATED",
	})

	env := &relay.OutboxEnvelope{
		EventID:       "0192e2b3-7c8a-7890-a123-000000000001",
		EventType:     "parcel.booked.v1",
		AggregateType: "parcel",
		AggregateID:   "parcel-abc-001",
		Payload:       payload,
		OccurredAt:    time.Now().Format(time.RFC3339),
	}

	err := handler(context.Background(), amqp.Delivery{}, env)
	if err != nil {
		t.Fatalf("unexpected handler error: %v", err)
	}

	if len(repo.inAppNotifications) != 1 {
		t.Fatalf("expected 1 notification inserted, got %d", len(repo.inAppNotifications))
	}

	notif := repo.inAppNotifications[0]
	if notif.UserID != senderID {
		t.Errorf("expected user_id %s, got %s", senderID, notif.UserID)
	}
	if notif.Title != "Parcel Booked" {
		t.Errorf("expected Title 'Parcel Booked', got %s", notif.Title)
	}
	if notif.EventType != "parcel.booked.v1" {
		t.Errorf("expected event_type parcel.booked.v1, got %s", notif.EventType)
	}

	// Idempotency: re-running same event_id should be skipped
	err = handler(context.Background(), amqp.Delivery{}, env)
	if err != nil {
		t.Fatalf("unexpected error on duplicate run: %v", err)
	}
	if len(repo.inAppNotifications) != 1 {
		t.Errorf("expected still 1 notification after duplicate, got %d", len(repo.inAppNotifications))
	}
}

func TestInAppNotificationHandler_ParcelDeliveryFailed_IncludesDispatcher(t *testing.T) {
	repo := newMockDeliveryRepo()
	idemp := idempotency.NewMemoryStore()
	handler := NewInAppNotificationHandler(repo, idemp, nil)

	senderID := "user-cust-456"
	payload, _ := json.Marshal(InAppNotificationPayload{
		ParcelID:       "parcel-fail-002",
		TrackingNumber: "SD-20261120-FAIL02",
		SenderID:       &senderID,
		Reason:         "Customer not at address",
	})

	env := &relay.OutboxEnvelope{
		EventID:       "0192e2b3-7c8a-7890-a123-000000000002",
		EventType:     "parcel.delivery_failed.v1",
		AggregateType: "parcel",
		AggregateID:   "parcel-fail-002",
		Payload:       payload,
		OccurredAt:    time.Now().Format(time.RFC3339),
	}

	err := handler(context.Background(), amqp.Delivery{}, env)
	if err != nil {
		t.Fatalf("unexpected handler error: %v", err)
	}

	// Should create 2 notifications: 1 for customer, 1 for role:DISPATCHER
	if len(repo.inAppNotifications) != 2 {
		t.Fatalf("expected 2 notifications, got %d", len(repo.inAppNotifications))
	}

	hasCustomer := false
	hasDispatcher := false
	for _, n := range repo.inAppNotifications {
		if n.UserID == senderID {
			hasCustomer = true
		}
		if n.UserID == "role:DISPATCHER" {
			hasDispatcher = true
		}
	}

	if !hasCustomer {
		t.Error("missing notification for customer")
	}
	if !hasDispatcher {
		t.Error("missing broadcast notification for role:DISPATCHER")
	}
}

func TestInAppNotificationHandler_UnsupportedEvent(t *testing.T) {
	repo := newMockDeliveryRepo()
	idemp := idempotency.NewMemoryStore()
	handler := NewInAppNotificationHandler(repo, idemp, nil)

	env := &relay.OutboxEnvelope{
		EventID:       "0192e2b3-7c8a-7890-a123-000000000003",
		EventType:     "system.unknown.v1",
		AggregateType: "system",
		AggregateID:   "sys-1",
		Payload:       []byte(`{}`),
		OccurredAt:    time.Now().Format(time.RFC3339),
	}

	err := handler(context.Background(), amqp.Delivery{}, env)
	if err != nil {
		t.Fatalf("unexpected handler error: %v", err)
	}
	if len(repo.inAppNotifications) != 0 {
		t.Errorf("expected 0 notifications for unsupported event, got %d", len(repo.inAppNotifications))
	}
}

func TestInAppNotificationHandler_ResolvesTrackingNumberAndSkipsDuplicateDelivery(t *testing.T) {
	repo := newMockDeliveryRepo()
	idemp := idempotency.NewMemoryStore()
	handler := NewInAppNotificationHandler(repo, idemp, nil)

	courierID := "user-courier-1"
	payload, _ := json.Marshal(InAppNotificationPayload{
		ParcelID:  "0192e2b3-7c8a-7890-a123-000000000010",
		CourierID: &courierID,
	})
	env := &relay.OutboxEnvelope{
		EventID:       "0192e2b3-7c8a-7890-a123-000000000011",
		EventType:     "parcel.assigned.v1",
		AggregateType: "parcel",
		AggregateID:   "0192e2b3-7c8a-7890-a123-000000000010",
		Payload:       payload,
		OccurredAt:    time.Now().Format(time.RFC3339),
	}
	if err := handler(context.Background(), amqp.Delivery{}, env); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(repo.inAppNotifications) == 0 || repo.inAppNotifications[0].Body != "You have been assigned parcel SD-20261201-MOCK01 for delivery." {
		t.Fatalf("expected resolved tracking number in courier notification, got %+v", repo.inAppNotifications)
	}

	// Secondary delivery sub-event without new_status/tracking_number should not create duplicate notification
	before := len(repo.inAppNotifications)
	secEnv := &relay.OutboxEnvelope{
		EventID:       "0192e2b3-7c8a-7890-a123-000000000012",
		EventType:     "parcel.delivered.v1",
		AggregateType: "parcel",
		AggregateID:   "0192e2b3-7c8a-7890-a123-000000000010",
		Payload:       []byte(`{"parcel_id":"0192e2b3-7c8a-7890-a123-000000000010","proof_type":"SIGNATURE"}`),
		OccurredAt:    time.Now().Format(time.RFC3339),
	}
	if err := handler(context.Background(), amqp.Delivery{}, secEnv); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(repo.inAppNotifications) != before {
		t.Fatalf("expected duplicate delivery sub-event to be skipped, got %d new notifications", len(repo.inAppNotifications)-before)
	}
}

func runInAppEvent(t *testing.T, repo *mockDeliveryRepo, eventID, eventType, payload string) {
	t.Helper()
	handler := NewInAppNotificationHandler(repo, idempotency.NewMemoryStore(), nil)
	env := &relay.OutboxEnvelope{
		EventID:       eventID,
		EventType:     eventType,
		AggregateType: "parcel",
		AggregateID:   "0192e2b3-7c8a-7890-a123-000000000020",
		Payload:       []byte(payload),
		OccurredAt:    time.Now().Format(time.RFC3339),
	}
	if err := handler(context.Background(), amqp.Delivery{}, env); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestInAppNotificationHandler_AssignedNotifiesEachPartyOnce(t *testing.T) {
	repo := newMockDeliveryRepo()
	// Dispatch sub-event: has courier_id, no new_status/tracking_number -> courier only.
	runInAppEvent(t, repo, "0192e2b3-7c8a-7890-a123-000000000021", "parcel.assigned.v1",
		`{"parcel_id":"p1","courier_id":"user-courier-1","sender_id":"user-cust-1"}`)
	if len(repo.inAppNotifications) != 1 || repo.inAppNotifications[0].UserID != "user-courier-1" {
		t.Fatalf("expected exactly one courier notification, got %+v", repo.inAppNotifications)
	}
	// Canonical transition event: has new_status, no courier_id -> sender only.
	runInAppEvent(t, repo, "0192e2b3-7c8a-7890-a123-000000000022", "parcel.assigned.v1",
		`{"parcel_id":"p1","tracking_number":"SD-1","new_status":"ASSIGNED","sender_id":"user-cust-1"}`)
	if len(repo.inAppNotifications) != 2 || repo.inAppNotifications[1].UserID != "user-cust-1" {
		t.Fatalf("expected one sender notification from canonical event, got %+v", repo.inAppNotifications)
	}
}

func TestInAppNotificationHandler_OutForDeliverySkipsSecondaryEvent(t *testing.T) {
	repo := newMockDeliveryRepo()
	runInAppEvent(t, repo, "0192e2b3-7c8a-7890-a123-000000000023", "parcel.out_for_delivery.v1",
		`{"parcel_id":"p1","courier_id":"user-courier-1","sender_id":"user-cust-1","started_at":"2026-12-04T10:00:00Z"}`)
	if len(repo.inAppNotifications) != 0 {
		t.Fatalf("expected delivery-run sub-event to be skipped, got %+v", repo.inAppNotifications)
	}
	runInAppEvent(t, repo, "0192e2b3-7c8a-7890-a123-000000000024", "parcel.out_for_delivery.v1",
		`{"parcel_id":"p1","tracking_number":"SD-1","new_status":"OUT_FOR_DELIVERY","sender_id":"user-cust-1"}`)
	if len(repo.inAppNotifications) != 1 || repo.inAppNotifications[0].UserID != "user-cust-1" {
		t.Fatalf("expected one sender notification from canonical event, got %+v", repo.inAppNotifications)
	}
}

func TestInAppNotificationHandler_CourierUnassignedAndMerchantApproved(t *testing.T) {
	repo := newMockDeliveryRepo()
	runInAppEvent(t, repo, "0192e2b3-7c8a-7890-a123-000000000025", "courier.unassigned.v1",
		`{"parcel_id":"p1","courier_id":"user-courier-1"}`)
	runInAppEvent(t, repo, "0192e2b3-7c8a-7890-a123-000000000026", "merchant.approved.v1",
		`{"merchant_id":"m1","owner_user_id":"user-merch-1"}`)
	if len(repo.inAppNotifications) != 2 {
		t.Fatalf("expected 2 notifications, got %+v", repo.inAppNotifications)
	}
}
