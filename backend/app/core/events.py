import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Any, AsyncGenerator, Dict, List, Optional, Set
from app.core.config import settings

logger = logging.getLogger("ledgerguard.events")


class EventStreamManager:
    """
    Event pipeline broadcaster supporting Redis Streams with automatic
    in-memory async queue fallback when Redis is unavailable.
    """

    STREAM_KEY = "ledgerguard:events"

    def __init__(self) -> None:
        self._subscribers: Set[asyncio.Queue] = set()
        self._recent_events: List[Dict[str, Any]] = []
        self._redis_client = None
        self._redis_checked = False

    def _get_redis(self):
        if self._redis_checked:
            return self._redis_client
        self._redis_checked = True
        try:
            import redis

            client = redis.Redis.from_url(
                settings.REDIS_URL,
                socket_connect_timeout=0.4,
                socket_timeout=0.4,
                decode_responses=True,
            )
            client.ping()
            self._redis_client = client
            logger.info("Connected to Redis for window features & event streams.")
        except Exception:
            self._redis_client = None
            logger.info("Redis unavailable; using in-process event stream fallback.")
        return self._redis_client

    @property
    def backend_mode(self) -> str:
        return "redis_streams" if self._get_redis() is not None else "in_memory_fallback"

    def cache_get(self, key: str) -> Optional[str]:
        client = self._get_redis()
        if not client:
            return None
        try:
            return client.get(key)
        except Exception:
            return None

    def cache_set(self, key: str, value: str, ttl_seconds: int = 300) -> None:
        client = self._get_redis()
        if not client:
            return
        try:
            client.setex(key, ttl_seconds, value)
        except Exception:
            pass

    def publish_sync(self, event_type: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        event = {
            "id": f"evt_{int(datetime.now(timezone.utc).timestamp() * 1000)}_{len(self._recent_events) + 1}",
            "type": event_type,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "payload": payload,
        }
        self._recent_events.append(event)
        if len(self._recent_events) > 100:
            self._recent_events = self._recent_events[-100:]

        client = self._get_redis()
        if client is not None:
            try:
                client.xadd(
                    self.STREAM_KEY,
                    {"type": event_type, "data": json.dumps(event)},
                    maxlen=500,
                )
            except Exception:
                pass

        for queue in list(self._subscribers):
            try:
                queue.put_nowait(event)
            except asyncio.QueueFull:
                pass
        return event

    async def publish(self, event_type: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        return self.publish_sync(event_type, payload)

    def recent(self, limit: int = 20) -> List[Dict[str, Any]]:
        return list(reversed(self._recent_events[-limit:]))

    async def subscribe(self) -> AsyncGenerator[str, None]:
        queue: asyncio.Queue = asyncio.Queue(maxsize=100)
        self._subscribers.add(queue)
        try:
            init_event = {
                "type": "connected",
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "payload": {"mode": self.backend_mode},
            }
            yield f"data: {json.dumps(init_event)}\n\n"
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield f"data: {json.dumps(event)}\n\n"
                except asyncio.TimeoutError:
                    heartbeat = {
                        "type": "heartbeat",
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                        "payload": {"mode": self.backend_mode},
                    }
                    yield f"data: {json.dumps(heartbeat)}\n\n"
        finally:
            self._subscribers.discard(queue)


event_manager = EventStreamManager()
