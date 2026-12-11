# Property Deal: one container serves the built client, the API and Socket.IO.
#   docker build -t property-deal .
#   docker run -p 8080:8080 property-deal   →  http://localhost:8080

# ---- Build: install everything, build the client, drop dev tooling ----------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages ./packages
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

# ---- Run: only what the server needs ----------------------------------------
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/shared/package.json ./packages/shared/
COPY --from=build /app/packages/shared/src ./packages/shared/src
COPY --from=build /app/packages/shared/tsconfig.json ./packages/shared/
COPY --from=build /app/packages/server/package.json /app/packages/server/tsconfig.json ./packages/server/
COPY --from=build /app/packages/server/src ./packages/server/src
COPY --from=build /app/packages/server/public ./packages/server/public
COPY --from=build /app/packages/client/package.json ./packages/client/
COPY --from=build /app/packages/client/dist ./packages/client/dist
COPY --from=build /app/tsconfig.base.json ./
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:${PORT}/health || exit 1
# Run node directly (not through npm) so SIGTERM reaches the server for a clean shutdown.
CMD ["node", "--import", "tsx", "packages/server/src/index.ts"]
