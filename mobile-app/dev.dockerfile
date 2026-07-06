FROM node:24-alpine

WORKDIR /app

COPY . .

# Install dependencies
RUN npm install

# Copy everything

# Expose ports
# 5173 - Vite dev server
# 8100 - Ionic serve (if using ionic serve)
EXPOSE 5173 8100

# Run Vite dev server
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]