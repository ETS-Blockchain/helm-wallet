# syntax=docker/dockerfile:1

ARG HELM_REPOSITORY=https://github.com/snakedye/helm.git
ARG HELM_COMMIT=6a1a712be218500a1b06c13e22eef3ec1686ab8c

FROM rust:1.93-bookworm@sha256:7c4ae649a84014c467d79319bbf17ce2632ae8b8be123ac2fb2ea5be46823f31 AS builder
ARG HELM_REPOSITORY
ARG HELM_COMMIT

RUN apt-get update \
    && apt-get install --yes --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /usr/src
RUN git clone "$HELM_REPOSITORY" helm \
    && git -C helm checkout --detach "$HELM_COMMIT" \
    && test "$(git -C helm rev-parse HEAD)" = "$HELM_COMMIT"

WORKDIR /usr/src/helm
RUN cargo build --release --locked --bin helm

FROM debian:bookworm-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e AS runtime
ARG HELM_COMMIT

RUN apt-get update \
    && apt-get install --yes --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system --gid 10001 helm \
    && useradd --system --uid 10001 --gid helm \
        --home-dir /var/lib/helm --shell /usr/sbin/nologin helm \
    && install -d -m 0700 -o helm -g helm /var/lib/helm

COPY --from=builder /usr/src/helm/target/release/helm /usr/local/bin/helm
COPY entrypoint.sh /usr/local/bin/helm-entrypoint
RUN chmod 0755 /usr/local/bin/helm /usr/local/bin/helm-entrypoint

LABEL org.opencontainers.image.title="Helm Node" \
      org.opencontainers.image.description="Pinned Helm node with persistent key and ledger" \
      org.opencontainers.image.source="https://github.com/snakedye/helm" \
      org.opencontainers.image.revision="${HELM_COMMIT}" \
      org.opencontainers.image.licenses="UNLICENSED"

ENV HELM_NETWORK_NAME=helm-testnet \
    HELM_API_PORT=3333 \
    HELM_P2P_PORT=9000 \
    HELM_INDEX_DB_PATH=/var/lib/helm/index.db \
    HELM_BLOCK_FILE=/var/lib/helm/blocks.dat \
    HELM_COMMIT=${HELM_COMMIT}

WORKDIR /var/lib/helm
USER helm
VOLUME ["/var/lib/helm"]
EXPOSE 3333 9000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["curl", "--fail", "--silent", "--show-error", "--max-time", "5", "http://127.0.0.1:3333/info"]

ENTRYPOINT ["/usr/local/bin/helm-entrypoint"]
CMD ["helm"]
