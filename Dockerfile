# Build only the connector backends and commands GameShelf uses. Keep test
# servers in a separate binary so they are never shipped in the runtime.
FROM golang:1.27.5-alpine3.25 AS connector-build
ARG GAMESHELF_SECURITY_EPOCH=development
RUN apk upgrade --no-cache
WORKDIR /connector
COPY connectors/rclone/go.mod connectors/rclone/go.sum ./
RUN go mod download
COPY connectors/rclone/main.go connectors/rclone/cat.go ./
COPY connectors/rclone/notices/ ./notices/
RUN go run ./notices /out/licenses && cp /usr/local/go/LICENSE /out/licenses/Go.txt
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags "-X github.com/rclone/rclone/fs.Version=v1.76.1-gameshelf" -o /out/rclone .

# Build stage
FROM golang:1.27.5-alpine3.25 AS build
ARG GAMESHELF_SECURITY_EPOCH=development
RUN apk upgrade --no-cache && apk add --no-cache openssh-client
COPY --from=connector-build /out/rclone /usr/local/bin/rclone

WORKDIR /app

# Copy only what Go needs to build, leave out go.sum as it's not used
COPY go.mod ./
RUN go mod download

COPY cmd/gameshelf/ ./cmd/gameshelf/
COPY web/ ./web/

ARG GAMESHELF_BUILD_VERSION=Development
ARG GAMESHELF_BUILD_CHANNEL=development
ARG GAMESHELF_RELEASE_NOTES_B64=
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build \
    -ldflags "-X main.buildVersion=${GAMESHELF_BUILD_VERSION} -X main.buildChannel=${GAMESHELF_BUILD_CHANNEL} -X main.buildReleaseNotesB64=${GAMESHELF_RELEASE_NOTES_B64}" \
    -o gameshelf ./cmd/gameshelf

# Userspace NFS adapter; the app never mounts filesystems or needs extra capabilities.
FROM alpine:3.25.0 AS network-build
ARG GAMESHELF_SECURITY_EPOCH=development
# Alpine's packaged libnfs trails the patched upstream release. Keep the
# read-only adapter dynamically linked so operators can replace the LGPL library.
RUN apk upgrade --no-cache && apk add --no-cache build-base cmake ca-certificates wget
RUN wget -O /tmp/libnfs.tar.gz https://codeload.github.com/sahlberg/libnfs/tar.gz/refs/tags/libnfs-8.0.1 \
    && printf '%s  %s\n' 03653086471ceddd846077151adc6fda9ebc47118010a196e27f4f2e3e5e32f0 /tmp/libnfs.tar.gz | sha256sum -c - \
    && mkdir -p /src/libnfs /out/licenses/libnfs \
    && tar -xzf /tmp/libnfs.tar.gz -C /src/libnfs --strip-components=1 \
    && cmake -S /src/libnfs -B /src/libnfs/build -DCMAKE_BUILD_TYPE=Release \
       -DCMAKE_INSTALL_PREFIX=/usr/local -DBUILD_SHARED_LIBS=ON -DENABLE_TLS=OFF \
       -DENABLE_TESTS=OFF -DENABLE_UTILS=OFF -DENABLE_EXAMPLES=OFF \
    && cmake --build /src/libnfs/build --parallel 2 \
    && cmake --install /src/libnfs/build \
    && cp /src/libnfs/COPYING /src/libnfs/LICENCE-LGPL-2.1.txt /src/libnfs/LICENCE-BSD.txt /out/licenses/libnfs/ \
    && printf '%s\n' 'libnfs 8.0.1: https://github.com/sahlberg/libnfs/releases/tag/libnfs-8.0.1' > /out/licenses/libnfs/SOURCE.txt \
    && mkdir -p /out/package/usr/local/lib /out/package/usr/share/licenses/gameshelf-network \
    && cp -a /usr/local/lib/libnfs.so* /out/package/usr/local/lib/ \
    && cp -a /out/licenses/libnfs /out/package/usr/share/licenses/gameshelf-network/ \
    && apk mkpkg --files /out/package --info name:libnfs --info version:8.0.1-r0 \
       --info "arch:$(apk --print-arch)" --info license:LGPL-2.1-or-later \
       --info url:https://github.com/sahlberg/libnfs --info depends:musl \
       --info 'description:GameShelf source build of the libnfs shared library' \
       --output /out/libnfs-8.0.1-r0.apk
COPY native/network-nfs.c /src/network-nfs.c
RUN cc -O2 -Wall -Wextra -Werror -fstack-protector-strong -D_FORTIFY_SOURCE=2 -fPIE -pie \
    -I/usr/local/include /src/network-nfs.c -L/usr/local/lib \
    -Wl,-z,relro,-z,now -lnfs -o /gameshelf-nfs

# Runtime stage
FROM alpine:3.25.0
ARG GAMESHELF_SECURITY_EPOCH=development
# Apply security fixes published since the base image was built.
RUN apk upgrade --no-cache && apk add --no-cache openssh-client ca-certificates
WORKDIR /app

COPY --from=build /app/gameshelf .
COPY --from=network-build /gameshelf-nfs .
# Register the source-built library with apk so image scans retain its version.
COPY --from=network-build /out/libnfs-8.0.1-r0.apk /tmp/libnfs-8.0.1-r0.apk
RUN apk add --allow-untrusted --no-network /tmp/libnfs-8.0.1-r0.apk \
    && rm /tmp/libnfs-8.0.1-r0.apk
COPY --from=connector-build /out/rclone /usr/local/bin/rclone
COPY --from=connector-build /out/licenses /usr/share/licenses/gameshelf-network
RUN addgroup -S -g 10001 gameshelf \
    && adduser -S -D -H -u 10001 -G gameshelf -s /sbin/nologin gameshelf \
    && mkdir -p /data && chown 10001:10001 /data \
    && chmod 0555 /app /app/gameshelf /app/gameshelf-nfs /usr/local/bin/rclone

# Numeric IDs make bind-mount permissions predictable and allow runtime overrides.
# Keep the executable root-owned; the application only needs read access to games.
USER 10001:10001

# Docker creates writable state storage when no explicit /data mount is supplied.
VOLUME ["/data"]

# Default internal port; GAMESHELF_ADDR can override the listener address.
EXPOSE 8080

ENTRYPOINT ["/app/gameshelf"]
