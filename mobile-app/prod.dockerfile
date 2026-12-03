# ---- 1. install deps ----
FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

# ---- 2. build the web bundle ----
# Vite inlines VITE_* at build time, so they are build args, not runtime env.
FROM deps AS build
ARG VITE_ADMIN_API_URL
ARG VITE_RPC_URL
ARG VITE_RPC_HOST
ARG VITE_ENERGYHUB_URL
ARG VITE_ACCESS_TOKEN_KEY
ARG VITE_REFRESH_TOKEN_KEY
ARG VITE_WALLET_SIGNATURE_MESSAGE
ENV VITE_ADMIN_API_URL=$VITE_ADMIN_API_URL \
    VITE_RPC_URL=$VITE_RPC_URL \
    VITE_RPC_HOST=$VITE_RPC_HOST \
    VITE_ENERGYHUB_URL=$VITE_ENERGYHUB_URL \
    VITE_ACCESS_TOKEN_KEY=$VITE_ACCESS_TOKEN_KEY \
    VITE_REFRESH_TOKEN_KEY=$VITE_REFRESH_TOKEN_KEY \
    VITE_WALLET_SIGNATURE_MESSAGE=$VITE_WALLET_SIGNATURE_MESSAGE
COPY . .
RUN npx vite build --mode production

# ---- 3. optional: export only the built files (for CI or `cap sync` on a Mac) ----
#   docker build --target dist --output type=local,dest=./dist .
FROM scratch AS dist
COPY --from=build /app/dist /

# ---- 4. runtime (default target): static files served by Caddy ----
FROM caddy:2-alpine AS runtime
# No TLS or admin API here: the public `proxy` service terminates HTTPS.
ENV XDG_CONFIG_HOME=/tmp XDG_DATA_HOME=/tmp
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
USER 65532:65532
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
