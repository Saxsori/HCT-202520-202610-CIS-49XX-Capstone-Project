from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from services.forecast_service import display_forecast
from cache.redis_cache import ping
from routers import forecast_api

app = FastAPI(title="Energy Forecast Service")


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(forecast_api.router)


@app.on_event("startup")
def _startup():
    if ping():
        print("✅ Redis cache connected")
    else:
        print("⚠️  Redis unavailable — running without cache")


@app.get("/")
def root():
    return {
        "service": "Energy Forecast",
        "status": "running"
    }