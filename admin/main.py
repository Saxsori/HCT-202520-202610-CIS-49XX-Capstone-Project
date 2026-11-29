from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from services.admin_service import create_admin_if_missing
from data.database import engine
import data.models as models
from routers import home, households, wallet, users, dashboard, auth, metrics, settlements
from fastapi.staticfiles import StaticFiles
from core.admin_guard import AdminAuthRedirect
from fastapi.responses import RedirectResponse
from core.config import settings


models.Base.metadata.create_all(bind=engine)

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
		# settings.VITE_URL,
		# settings.IONIC_URL,
		# settings.WEB_SQLITE_URL,
		settings.ENERGYHUB_URL
	],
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


@app.exception_handler(AdminAuthRedirect)
def admin_auth_redirect_handler(request: Request, exc: AdminAuthRedirect):
	return RedirectResponse(url="/admin/", status_code=status.HTTP_302_FOUND)


app.include_router(home.router)
app.include_router(households.router)
app.include_router(dashboard.router)
app.include_router(users.router)
app.include_router(auth.router)
app.include_router(wallet.router)
app.include_router(metrics.router)
app.include_router(settlements.router)
