FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json ./client/package.json
COPY server/package.json ./server/package.json
RUN npm ci --workspace server --include-workspace-root=false
COPY tsconfig.base.json ./
COPY shared ./shared
COPY server ./server
EXPOSE 3001
CMD ["npm", "run", "start", "--workspace", "server"]
