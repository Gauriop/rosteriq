from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from .bootstrap import init_db
from .config import CORS_ORIGINS
from .routers import auth, crud, insights, roster


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()   # create tables, ensure admin user, seed demo data on first run
    yield


app = FastAPI(title="RosterIQ API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])

app.include_router(auth.router)
for r in crud.routers:
    app.include_router(r)
app.include_router(roster.router)
app.include_router(insights.router)

@app.get("/", include_in_schema=False)
def root():
    return RedirectResponse("/docs")   # the bare URL opens the interactive API docs
@app.get("/api/health")
def health():
    return {"status": "ok"}