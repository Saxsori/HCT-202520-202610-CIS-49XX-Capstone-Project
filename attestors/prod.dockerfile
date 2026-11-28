# install dependencies
FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
# clean install
RUN npm ci

# build dependencies
FROM deps AS build
COPY . .
RUN npm run build

# ommit the dev dependencies, remove cache clean the built modules from raw typescript, markdowns etc..
FROM node:22-alpine AS prod-deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force \
&& find node_modules -type f \( -name "*.md" -o -name "*.map" -o -name "*.ts" ! -name "*.d.ts" \) -delete 2>/dev/null || true

# use modules , and final, compiled, and production-ready code to run 
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build     --chown=node:node /app/dist ./dist
COPY --chown=node:node package*.json ./
USER node

ARG ATTESTOR_ID=1
ENV ATTESTOR_ID=${ATTESTOR_ID}

CMD ["sh", "-c", "exec npm run start:attestor-${ATTESTOR_ID}"]