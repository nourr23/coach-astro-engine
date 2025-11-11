FROM node:20-slim

WORKDIR /app

COPY package*.json ./
RUN npm install --production

COPY src ./src
COPY ephe ./ephe

ENV PORT=8080
ENV EPHE_PATH=/app/ephe

EXPOSE 8080

CMD ["node", "src/index.js"]
