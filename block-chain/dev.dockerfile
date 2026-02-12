FROM node:24-alpine

RUN apk add --no-cache curl

WORKDIR /app

COPY . .

RUN npm install

RUN npx hardhat compile

EXPOSE 8545

# Run with host binding for external access
CMD ["npx", "hardhat", "node", "--hostname", "0.0.0.0"]