FROM golang:1.26-alpine AS build
WORKDIR /src
ENV CGO_ENABLED=0 GOFLAGS=-trimpath
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN go build -ldflags="-s -w" -o /out/humanhistory ./cmd/humanhistory

# Alpine rather than distroless so `railway ssh` has a shell for admin commands (e.g. /humanhistory admin status).
FROM alpine:3.22
RUN apk add --no-cache ca-certificates tzdata && adduser -D -H -u 10001 app
COPY --from=build /out/humanhistory /humanhistory
USER app
ENTRYPOINT ["/humanhistory"]
