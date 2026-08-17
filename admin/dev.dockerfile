FROM python:3.12-slim

# Install Docker CLI inside the container
# Note: This is for development purposes. In production, you would typically not run Docker inside a container.
# cuz we need to run the simulator inside the container, and it needs to communicate with the host's Docker daemon to run the simulator
RUN apt-get update && apt-get install -y \
    docker.io \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]