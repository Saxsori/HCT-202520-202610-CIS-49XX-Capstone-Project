FROM node:24-alpine

RUN apk add --no-cache curl

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm install

# Copy everything
COPY . .

# Compile contracts
RUN npx hardhat compile

EXPOSE 8545

# Run with host binding for external access
CMD ["npx", "hardhat", "node", "--hostname", "0.0.0.0"]