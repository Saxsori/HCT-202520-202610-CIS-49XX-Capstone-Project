FROM python:3.12-slim AS builder
# Disables the local download cache
# Stops pip from contacting PyPI to check for newer versions of pip itself every time it runs
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
# removes the temporary metadata downloaded by apt-get update
RUN apt-get update && apt-get install -y --no-install-recommends build-essential \
    && rm -rf /var/lib/apt/lists/*
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
WORKDIR /build
COPY requirements.txt .
# installs your Python dependencies without compiling .pyc bytecode files, then deletes all __pycache__ and test/tests folders that holds testing files of third party packages
RUN pip install --no-compile -r requirements.txt \
	&& find /opt/venv -type d -name "__pycache__" -prune -exec rm -rf {} + \
	&& find /opt/venv -type d \( -name tests -o -name test \) -prune -exec rm -rf {} +


# Forces stdout and stderr streams to output immediately without buffering, ensuring container logs appear in real time
# Prevents Python from writing .pyc files to disk
FROM python:3.12-slim AS runtime
ENV PATH="/opt/venv/bin:$PATH" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/* \
	&& groupadd -g 1000 app && useradd -u 1000 -g app -d /app app

# Docker CLI only. It talks to the host daemon through the socket mounted in docker-compose.yml
COPY --from=docker:27-cli /usr/local/bin/docker /usr/local/bin/docker
# Uncomment only if deployment_service.py runs "docker compose ..."
# COPY --from=docker:27-cli /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose

WORKDIR /app
COPY --from=builder /opt/venv /opt/venv
COPY --chown=app:app . .
RUN mkdir -p /app/db && chown -R app:app /app/db

# Runs as "app" by default. The Docker socket is root-owned, so in docker-compose.yml
# either set "user: root" (Docker Desktop) or add the socket's GID with "group_add".
USER app
EXPOSE 8000
# one worker: SQLite does not like concurrent writers.
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--proxy-headers", "--forwarded-allow-ips", "*"]