# Zwei Stufen: bauen (node), ausliefern (nginx). Gebaut wird auf dem Server (platform/AUSBAU-NACH-UMZUG.md 3a).
# Der Build-Befehl ist `npm run build` (tsc --noEmit && vite build): ein Typfehler bricht ab.
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Für die Versionsanzeige; ohne Angabe zeigt das Spiel den Build-Zeitpunkt (src/core/Version.ts)
ARG GIT_SHA=""
ARG BUILD_NUMBER=""
ENV GIT_SHA=$GIT_SHA BUILD_NUMBER=$BUILD_NUMBER
RUN npm run build

FROM nginx:alpine
COPY --from=build /src/dist /usr/share/nginx/html
COPY deploy/nginx-container.conf /etc/nginx/conf.d/default.conf
HEALTHCHECK --interval=30s --timeout=5s --retries=3 --start-period=10s \
  CMD wget -q -O /dev/null http://127.0.0.1/index.html || exit 1
