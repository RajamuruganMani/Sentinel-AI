from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta
from threading import Lock


class LoginRateLimiter:
    def __init__(self, max_attempts: int, window_minutes: int) -> None:
        self.max_attempts = max_attempts
        self.window = timedelta(minutes=window_minutes)
        self._attempts: dict[str, deque[datetime]] = defaultdict(deque)
        self._lock = Lock()

    def is_limited(self, identity: str, ip_address: str) -> bool:
        now = datetime.now(UTC)
        keys = (f"identity:{identity}", f"ip:{ip_address}")
        with self._lock:
            for key in keys:
                attempts = self._attempts[key]
                while attempts and attempts[0] <= now - self.window:
                    attempts.popleft()
                if len(attempts) >= self.max_attempts:
                    return True
            return False

    def record_attempt(self, identity: str, ip_address: str) -> None:
        now = datetime.now(UTC)
        with self._lock:
            for key in (f"identity:{identity}", f"ip:{ip_address}"):
                self._attempts[key].append(now)

    def clear(self, identity: str, ip_address: str) -> None:
        with self._lock:
            for key in (f"identity:{identity}", f"ip:{ip_address}"):
                self._attempts[key].clear()
