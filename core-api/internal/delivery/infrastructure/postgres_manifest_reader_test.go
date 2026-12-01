package infrastructure

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"io"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

type manifestMockDriver struct {
	lastQuery string
	rows      [][]driver.Value
}

func (d *manifestMockDriver) Open(name string) (driver.Conn, error) {
	return &manifestMockConn{driver: d}, nil
}

type manifestMockConn struct {
	driver *manifestMockDriver
}

func (c *manifestMockConn) Prepare(query string) (driver.Stmt, error) { return nil, nil }
func (c *manifestMockConn) Close() error                              { return nil }
func (c *manifestMockConn) Begin() (driver.Tx, error)                 { return nil, nil }

func (c *manifestMockConn) QueryContext(_ context.Context, query string, _ []driver.NamedValue) (driver.Rows, error) {
	c.driver.lastQuery = query
	return &manifestMockRows{
		cols: []string{
			"parcel_id", "tracking_number", "status", "destination_zone",
			"recipient_name", "recipient_phone", "delivery_street", "delivery_city",
			"delivery_postal_code", "delivery_latitude", "delivery_longitude",
			"fallback_latitude", "fallback_longitude", "weight_kg",
			"handling_instructions", "attempt_count", "assigned_at",
		},
		data: c.driver.rows,
	}, nil
}

type manifestMockRows struct {
	cols []string
	data [][]driver.Value
	idx  int
}

func (r *manifestMockRows) Columns() []string { return r.cols }
func (r *manifestMockRows) Close() error      { return nil }
func (r *manifestMockRows) Next(dest []driver.Value) error {
	if r.idx >= len(r.data) {
		return io.EOF
	}
	copy(dest, r.data[r.idx])
	r.idx++
	return nil
}

func TestPostgresManifestReader_GetActiveManifest_WithCoordinatesAndFallback(t *testing.T) {
	now := time.Now().UTC()
	drv := &manifestMockDriver{
		rows: [][]driver.Value{
			{
				"0192e2b3-7c8a-7890-a123-000000000001", "SD-20261201-ABCDEF", "ASSIGNED", "ZONE_COLOMBO_01",
				"Kasun", "+94771234567", "45 Galle Rd", "Colombo",
				"00300", 6.9114, 79.8501,
				6.9114, 79.8501, 1.5,
				"", int64(0), now,
			},
			{
				"0192e2b3-7c8a-7890-a123-000000000002", "SD-20261201-XYZ123", "ASSIGNED", "ZONE_KANDY_01",
				"Nimal", "+94779876543", "10 Peradeniya Rd", "Kandy",
				"20000", nil, nil,
				7.2906, 80.6337, 2.0,
				"", int64(1), now,
			},
		},
	}

	sql.Register("manifest_mock_driver", drv)
	db, err := sql.Open("manifest_mock_driver", "")
	if err != nil {
		t.Fatalf("sql.Open failed: %v", err)
	}
	defer db.Close()

	reader := NewPostgresManifestReader(db)
	items, err := reader.GetActiveManifest(context.Background(), uuid.New())
	if err != nil {
		t.Fatalf("GetActiveManifest failed: %v", err)
	}

	if !strings.Contains(drv.lastQuery, "LEFT JOIN postal_code_centroids") {
		t.Errorf("expected query to LEFT JOIN postal_code_centroids, got: %s", drv.lastQuery)
	}
	if len(items) != 2 {
		t.Fatalf("expected 2 manifest items, got %d", len(items))
	}

	if items[0].DeliveryPostalCode != "00300" || items[0].DeliveryLatitude == nil || *items[0].DeliveryLatitude != 6.9114 || items[0].DeliveryLongitude == nil || *items[0].DeliveryLongitude != 79.8501 {
		t.Errorf("unexpected exact coordinates on item 0: %+v", items[0])
	}
	if items[1].DeliveryPostalCode != "20000" || items[1].DeliveryLatitude != nil || items[1].DeliveryLongitude != nil {
		t.Errorf("expected nil exact coordinates on item 1, got (%v, %v)", items[1].DeliveryLatitude, items[1].DeliveryLongitude)
	}
	if items[1].FallbackLatitude == nil || *items[1].FallbackLatitude != 7.2906 || items[1].FallbackLongitude == nil || *items[1].FallbackLongitude != 80.6337 {
		t.Errorf("expected fallback centroid (7.2906, 80.6337) on item 1, got (%v, %v)", items[1].FallbackLatitude, items[1].FallbackLongitude)
	}
}
