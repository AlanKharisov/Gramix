# syntax=docker/dockerfile:1

# -----------------------------------------------------------------------------
# Build stage
# -----------------------------------------------------------------------------
FROM golang:1.25-alpine AS builder

WORKDIR /src

# Install git and CA certificates so go mod download can fetch private/public
# modules over HTTPS if needed.
RUN apk add --no-cache ca-certificates git

# Download dependencies first (cached layer) before copying source.
COPY go.mod go.sum ./
RUN go mod download

# Copy only Go source files.  This keeps the image free of .env, JSON keys,
# READMEs, and other local files that should never ship.
COPY *.go ./

# Build a statically-linked Linux binary.
#   - CGO_ENABLED=0           -> no dynamic libc dependency
#   - -s -w                   -> strip debug info to shrink binary
#   - -extldflags=-static     -> force fully static link
ENV CGO_ENABLED=0
ENV GOOS=linux
ENV GOARCH=amd64
RUN go build -ldflags="-s -w -extldflags=-static" -a -installsuffix cgo -o /bin/server .

# -----------------------------------------------------------------------------
# Runtime stage
# -----------------------------------------------------------------------------
FROM gcr.io/distroless/static-debian12:nonroot

WORKDIR /app

# Copy the compiled binary and make it owned by the nonroot user.
COPY --from=builder --chown=nonroot:nonroot /bin/server /app/server

# Cloud Run injects $PORT; the app defaults to 8010 when it is unset.
EXPOSE 8010

USER nonroot:nonroot

ENTRYPOINT ["/app/server"]
