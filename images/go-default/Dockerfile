FROM golang:1.27-bookworm

WORKDIR /opt/eevee
COPY trigger.go .
RUN CGO_ENABLED=0 go build -o /usr/local/bin/eevee-go trigger.go \
    && mkdir -p /app/src /app/test

# Keep the trigger outside the shared workspace mounts. Use the installed
# toolchain; submissions cannot request an automatic toolchain download.
ENV GOTOOLCHAIN=local GOWORK=off CGO_ENABLED=0
WORKDIR /app
CMD ["/usr/local/bin/eevee-go"]
