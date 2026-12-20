FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY package.json package-lock.json* ./
RUN (npm ci --omit=dev --legacy-peer-deps || npm install --omit=dev --legacy-peer-deps) \
  && npm install -g tsx

COPY tsconfig.json firebase-applet-config.json ./
COPY server ./server

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["tsx", "server/src/index.ts"]
