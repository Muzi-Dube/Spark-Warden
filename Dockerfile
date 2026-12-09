FROM node:20-slim AS client-build
WORKDIR /app/client
COPY client/package*.json ./
RUN npm install
COPY client/ ./
RUN npm run build

FROM node:20-slim
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY server.js app.js errors.js extraction.js fields.js gemini.js responseCache.js rules.js validation.js ./
COPY --from=client-build /app/public ./public
ENV PORT=8080
CMD ["node", "server.js"]
