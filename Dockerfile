FROM node:20-alpine
WORKDIR /app
COPY package.json ./
COPY index.js ./
COPY lib ./lib
ENV DATA_DIR=/data
VOLUME ["/data"]
CMD ["node", "index.js"]
