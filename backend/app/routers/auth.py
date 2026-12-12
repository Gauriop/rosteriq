from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import models as m
from ..auth import create_token, current_admin, hash_password, verify_password
from ..db import get_db
from ..schemas import ChangePasswordIn, LoginIn

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.query(m.AdminUser).filter(m.AdminUser.email == body.email.strip().lower()).first()
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Incorrect email or password")
    return {"access_token": create_token(user.email), "token_type": "bearer",
            "user": {"email": user.email, "name": user.name}}


@router.get("/me")
def me(user: m.AdminUser = Depends(current_admin)):
    return {"email": user.email, "name": user.name}


@router.post("/change-password")
def change_password(body: ChangePasswordIn, user: m.AdminUser = Depends(current_admin), db: Session = Depends(get_db)):
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(400, "Current password is incorrect")
    user.password_hash = hash_password(body.new_password)
    db.commit()
    return {"ok": True}