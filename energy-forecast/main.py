from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from services.forecast_service import display_forecast

from routers import forecast_api 

app = FastAPI(title="Energy Forecast Service")


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(forecast_api.router)


@app.get("/")
def root():
    return {
        "service": "Energy Forecast",
        "status": "running"
    }
