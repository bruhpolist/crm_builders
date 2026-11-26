FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json ./client/package.json
COPY server/package.json ./server/package.json
RUN npm ci
COPY tsconfig.base.json ./
COPY client ./client
COPY server ./server
COPY shared ./shared
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json ./client/package.json
COPY server/package.json ./server/package.json
# The TypeScript server runs with tsx, included in its workspace dependencies.
RUN npm ci --workspace server --include-workspace-root=false --include=dev
COPY tsconfig.base.json ./
COPY shared ./shared
COPY server ./server
COPY --from=build /app/client/dist ./client/dist
ENV NODE_ENV=production API_HOST=0.0.0.0 SERVE_CLIENT=true UPLOAD_DIR=/app/uploads ASSISTANT_ENABLED=false
RUN mkdir -p /app/uploads
EXPOSE 3001
CMD ["npm", "run", "start", "--workspace", "server"]
