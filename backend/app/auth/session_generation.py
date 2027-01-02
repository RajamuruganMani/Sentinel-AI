import secrets

_session_generation = secrets.token_urlsafe(32)


def get_session_generation() -> str:
    return _session_generation


def rotate_session_generation() -> str:
    global _session_generation
    _session_generation = secrets.token_urlsafe(32)
    return _session_generation
