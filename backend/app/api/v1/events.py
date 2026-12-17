from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.events import event_manager
from app.core.security import decode_access_token
from app.models.entities import User

router = APIRouter(prefix="/events", tags=["Real-Time Events"])


@router.get("/recent")
def get_recent_events(_current_user: User = Depends(get_current_user)):
    return {
        "mode": event_manager.backend_mode,
        "items": event_manager.recent(25),
    }


@router.get("/stream")
async def stream_events(
    token: str = Query(..., description="JWT access token for SSE subscription"),
    db: Session = Depends(get_db),
):
    try:
        payload = decode_access_token(token)
        user_id = int(payload["sub"])
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid SSE authentication token",
        )
    user = db.query(User).filter(User.id == user_id, User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Unauthorized")

    return StreamingResponse(
        event_manager.subscribe(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
