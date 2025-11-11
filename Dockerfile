FROM node:20-slim

# Install build tools (needed for swisseph native module)
RUN apt-get update && apt-get install -y \
    build-essential \
    python3 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm install --production

COPY src ./src
COPY ephe ./ephe

ENV PORT=8080
ENV EPHE_PATH=/app/ephe

EXPOSE 8080

CMD ["node", "src/index.js"]