# syntax=docker/dockerfile:1.7
# Stage 1: Build React/TypeScript Single Page Application
FROM node:20-alpine AS builder

WORKDIR /app

# Install dependencies first for efficient layer caching
COPY package.json package-lock.json ./
RUN npm ci

# Copy full frontend source code
COPY . .

# Set canonical base API URL (Agreement A3 & C15: /api/v1 for unified edge proxying)
ENV VITE_API_BASE_URL=/api/v1

# Public Google OAuth client ID for the "Sign in with Google" button. Passed as a build argument by
# .github/workflows/release-images.yml (repository variable GOOGLE_CLIENT_ID); empty = button disabled.
ARG VITE_GOOGLE_CLIENT_ID=""
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID

# Browser Google Maps key for the LocationPicker (repository variable GOOGLE_MAPS_API_KEY). It ends up in
# the public bundle, so restrict it in Google Cloud (HTTP referrers + Maps/Places/Geocoding only).
# Empty = map picker hidden, address fields stay manual.
ARG VITE_GOOGLE_MAPS_API_KEY=""
ENV VITE_GOOGLE_MAPS_API_KEY=$VITE_GOOGLE_MAPS_API_KEY

# Compile TypeScript and build production bundle via Vite
RUN npm run build

# Stage 2: Production Nginx Server (Hardened, Non-root USER 10001)
FROM nginx:1.25-alpine

# Create unprivileged service user and group matching SwiftDrop standard (SEC-016)
RUN addgroup -g 10001 -S swiftdrop && \
    adduser -u 10001 -S swiftdrop -G swiftdrop && \
    mkdir -p /var/cache/nginx /var/run /var/log/nginx && \
    touch /var/run/nginx.pid && \
    chown -R swiftdrop:swiftdrop /var/cache/nginx /var/run /var/run/nginx.pid /var/log/nginx /usr/share/nginx/html

# Replace default Nginx server block with SwiftDrop SPA configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy compiled static assets from builder stage
COPY --from=builder --chown=swiftdrop:swiftdrop /app/dist /usr/share/nginx/html

# Switch to unprivileged non-root user
USER swiftdrop:swiftdrop

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD wget --quiet --tries=1 --spider http://localhost:3000/healthz || exit 1

CMD ["nginx", "-g", "daemon off;"]

