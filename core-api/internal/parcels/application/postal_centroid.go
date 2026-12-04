package application

import "context"

// NearestPostalCode represents the closest Sri Lankan postal-code centroid to a coordinate pair.
type NearestPostalCode struct {
	PostalCode string  `json:"postal_code"`
	TownName   string  `json:"town_name"`
	Latitude   float64 `json:"latitude"`
	Longitude  float64 `json:"longitude"`
}

// PostalCentroidReader looks up the nearest postal code centroid for a geographic coordinate.
type PostalCentroidReader interface {
	FindNearest(ctx context.Context, lat, lng float64) (*NearestPostalCode, error)
}
