FROM node:24-trixie-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
# Use the bundled Linux bindings and verify SQLite before copying the runtime.
RUN npm ci --include=dev --ignore-scripts
COPY web ./web
RUN npm run build && npm prune --omit=dev --ignore-scripts \
    && node -e "new (require('better-sqlite3'))(':memory:').close()"

FROM node:24-trixie-slim
WORKDIR /app
ENV HOST=0.0.0.0 PORT=3000 DEMO_MODE=true KIRANA_DATA_DIR=/data
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/web/dist ./web/dist
COPY package.json server.js auth.js backup-service.js staff-sale.js gst-model.js purchase-model.js store-model.js ./
COPY app.js index.html styles.css README.md ./
COPY panels ./panels
COPY pwa ./pwa
COPY transformation ./transformation
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
CMD ["node", "server.js"]
