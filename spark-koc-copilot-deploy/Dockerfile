FROM node:20-alpine AS build
WORKDIR /app

COPY package.json ./
COPY client/package*.json ./client/
COPY server/package*.json ./server/
RUN npm install --prefix client && npm install --prefix server

COPY client ./client
COPY server ./server
RUN npm run build --prefix client

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/client/dist ./client/dist
COPY --from=build /app/server ./server

WORKDIR /app/server
EXPOSE 3001
CMD ["npm", "start"]
