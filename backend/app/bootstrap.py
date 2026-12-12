from . import models as m
from .auth import hash_password
from .config import ADMIN_EMAIL, ADMIN_PASSWORD, AUTO_SEED
from .db import Base, SessionLocal, engine
from .seed import seed_database


def ensure_admin(db) -> None:
    if not db.query(m.AdminUser).filter(m.AdminUser.email == ADMIN_EMAIL).first():
        db.add(m.AdminUser(email=ADMIN_EMAIL, name="Operations Admin", password_hash=hash_password(ADMIN_PASSWORD)))
        db.commit()


def init_db() -> None:
    Base.metadata.create_all(engine)
    db = SessionLocal()
    try:
        ensure_admin(db)
        if AUTO_SEED and db.query(m.Employee).count() == 0:
            seed_database(db)
    finally:
        db.close()