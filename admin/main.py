from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from services.admin_service import create_admin_if_missing
from data.database import engine
import data.models as models
from routers import home, households, users, home, dashboard, auth
from fastapi.staticfiles import StaticFiles


models.Base.metadata.create_all(bind=engine)

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:8100", "http://localhost:8080", "http://localhost:3000", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory="static"), name="static")

@app.on_event("startup")
async def startup_event():
    create_admin_if_missing()


@app.get("/health")
def health():
    return {"status": "ok"}


app.include_router(home.router)
app.include_router(households.router)
app.include_router(dashboard.router)
app.include_router(users.router)
app.include_router(auth.router)
