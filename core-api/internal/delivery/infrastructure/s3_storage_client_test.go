package infrastructure

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestS3StorageClient_GeneratePresignedURL_PublicBaseURL(t *testing.T) {
	cfg := S3StorageConfig{
		PublicBaseURL: "https://cdn.swiftdrop.io/proofs",
		Bucket:        "swiftdrop-proofs",
	}
	client := NewS3StorageClient(cfg)

	ctx := context.Background()
	url, err := client.GeneratePresignedURL(ctx, "2026/11/02/proof.jpg", 15*time.Minute)
	require.NoError(t, err)
	assert.Equal(t, "https://cdn.swiftdrop.io/proofs/2026/11/02/proof.jpg", url)
}

func TestS3StorageClient_GeneratePresignedURL_SigV4(t *testing.T) {
	cfg := S3StorageConfig{
		Endpoint:  "https://s3.ap-southeast-1.amazonaws.com",
		Bucket:    "swiftdrop-proofs",
		Region:    "ap-southeast-1",
		AccessKey: "AKIAIOSFODNN7EXAMPLE",
		SecretKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
	}
	client := NewS3StorageClient(cfg)

	ctx := context.Background()
	url, err := client.GeneratePresignedURL(ctx, "proofs/sample.png", 15*time.Minute)
	require.NoError(t, err)

	// Verify SigV4 query parameters
	assert.True(t, strings.HasPrefix(url, "https://s3.ap-southeast-1.amazonaws.com/swiftdrop-proofs/proofs/sample.png?"))
	assert.Contains(t, url, "X-Amz-Algorithm=AWS4-HMAC-SHA256")
	assert.Contains(t, url, "X-Amz-Credential=AKIAIOSFODNN7EXAMPLE")
	assert.Contains(t, url, "X-Amz-Expires=900")
	assert.Contains(t, url, "X-Amz-SignedHeaders=host")
	assert.Contains(t, url, "X-Amz-Signature=")
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestS3StorageClient_OpenProofPhoto(t *testing.T) {
	client := NewS3StorageClient(S3StorageConfig{
		Endpoint:  "https://acct.r2.cloudflarestorage.com",
		Bucket:    "swiftdrop-proofs",
		Region:    "auto",
		AccessKey: "test-key",
		SecretKey: "test-secret",
	})
	client.httpClient = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			assert.Equal(t, http.MethodGet, r.Method)
			assert.Equal(t, "/swiftdrop-proofs/proofs/sample.jpg", r.URL.Path)
			assert.Contains(t, r.Header.Get("Authorization"), "AWS4-HMAC-SHA256")
			return &http.Response{
				StatusCode: http.StatusOK,
				Header:     http.Header{"Content-Type": []string{"image/jpeg"}},
				Body:       io.NopCloser(strings.NewReader("r2-image-bytes")),
			}, nil
		}),
	}

	rc, contentType, err := client.OpenProofPhoto(context.Background(), "proofs/sample.jpg")
	require.NoError(t, err)
	defer rc.Close()

	got, err := io.ReadAll(rc)
	require.NoError(t, err)
	assert.Equal(t, []byte("r2-image-bytes"), got)
	assert.Equal(t, "image/jpeg", contentType)
}
