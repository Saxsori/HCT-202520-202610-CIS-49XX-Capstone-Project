FROM python:3.12-slim AS builder
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN apt-get update && apt-get install -y --no-install-recommends build-essential \
    && rm -rf /var/lib/apt/lists/*
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
WORKDIR /build

# CPU-only torch first, so the CUDA wheel and nvidia-* packages are never pulled
RUN pip install --no-compile torch==2.6.0 --index-url https://download.pytorch.org/whl/cpu
COPY requirements.txt .
RUN pip install --no-compile -r requirements.txt \
	&& find /opt/venv -type d -name "__pycache__" -prune -exec rm -rf {} + \
	&& find /opt/venv -type d \( -name tests -o -name test \) -prune -exec rm -rf {} +


FROM python:3.12-slim AS runtime
ENV PATH="/opt/venv/bin:$PATH" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 HF_HOME=/app/.cache/huggingface
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/* \
	&& groupadd -r app && useradd -r -g app -d /app app
WORKDIR /app
COPY --from=builder /opt/venv /opt/venv
COPY --chown=app:app . .
# Writable model cache; a named volume mounted here inherits this ownership
RUN mkdir -p /app/.cache/huggingface && chown -R app:app /app/.cache

USER app
EXPOSE 8001
# One worker: raise once you confirm the app holds no per-process state.
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8001", "--workers", "1", "--proxy-headers", "--forwarded-allow-ips", "*"]
