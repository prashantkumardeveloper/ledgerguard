from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.api.v1.auth import serialize_user
from app.core.database import get_db
from app.core.security import hash_password
from app.models.entities import Role, User
from app.schemas.auth import UserCreate, UserOut, UserUpdate
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/investigators", response_model=List[UserOut])
def list_investigators(
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    users = (
        db.query(User)
        .filter(User.is_active.is_(True))
        .order_by(User.role_name.asc(), User.full_name.asc())
        .all()
    )
    return [serialize_user(u) for u in users]


@router.get("", response_model=List[UserOut])
def list_users(
    _current_user: User = Depends(require_roles(["Admin", "Supervisor"])),
    db: Session = Depends(get_db),
):
    users = db.query(User).order_by(User.id.asc()).all()
    return [serialize_user(u) for u in users]


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    current_user: User = Depends(require_roles(["Admin"])),
    db: Session = Depends(get_db),
):
    email = payload.email.lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already exists")

    role = db.query(Role).filter(Role.name == payload.role_name).first()
    if not role:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid role")

    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        hashed_password=hash_password(payload.password),
        role_id=role.id,
        role_name=role.name,
        department=payload.department,
        is_active=True,
    )
    db.add(user)
    db.flush()

    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="USER_CREATED",
        entity_type="User",
        entity_id=str(user.id),
        metadata={"created_email": user.email, "role": user.role_name},
    )
    db.commit()
    db.refresh(user)
    return serialize_user(user)


@router.patch("/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: UserUpdate,
    current_user: User = Depends(require_roles(["Admin"])),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.department is not None:
        user.department = payload.department
    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.role_name is not None:
        role = db.query(Role).filter(Role.name == payload.role_name).first()
        if not role:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid role")
        user.role_id = role.id
        user.role_name = role.name

    record_audit_log(
        db,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role_name,
        action="USER_UPDATED",
        entity_type="User",
        entity_id=str(user.id),
        metadata=payload.model_dump(exclude_none=True),
    )
    db.commit()
    db.refresh(user)
    return serialize_user(user)
