FROM golang:1.26-alpine AS build
WORKDIR /src
ENV CGO_ENABLED=0 GOFLAGS=-trimpath
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN go build -ldflags="-s -w" -o /out/humanhistory ./cmd/humanhistory

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/humanhistory /humanhistory
USER nonroot:nonroot
ENTRYPOINT ["/humanhistory"]
