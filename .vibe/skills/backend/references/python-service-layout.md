# Python service layout (FastAPI / FastMCP)

The template's default for Python services. Checked with FastAPI 0.165, FastMCP 4.2 (mounting needs `fastmcp>=3`) and Ruff 0.17.

```
app/
  main.py              # builds the app or server; no logic
  consts.py            # becomes consts/ when it grows
  dependencies.py      # FastAPI Depends() adapters around services
  routers/             # FastAPI: one APIRouter per area    (+ strict ruff.toml)
  tools/               # FastMCP: one sub-server per area   (+ strict ruff.toml)
  services/<concept>/  # one function per file; __init__.py re-exports
  schemas/             # Pydantic models, one module per concept
  helpers/<concept>/   # shared helpers (sse/, validation/); no utils.py
tests/services/<concept>/  # mirrors services/
```

## Rules

1. **`main.py` is minimal**: create the app or server, include routers or mount sub-servers. Nothing else.
2. **Endpoints and tools are thin**: parse input, call one function, return its result. About 3 statements, never business logic. One `APIRouter` per area in `routers/`; for FastMCP, mount sub-servers from `tools/` once there are more than a handful of tools.
3. **Logic lives in `services/<concept>/`, one function per file** (`services/users/create_user.py`). The folder's `__init__.py` re-exports, so callers write `from app.services.users import create_user`. A small private helper used by one function stays in its file.
4. **Schemas**: `schemas/<concept>.py`, several models per module (not one per file).
5. **Shared helpers**: `helpers/<concept>/`. No catch-all `utils.py`.
6. **Constants**: `consts.py`, then a `consts/` folder. No magic numbers in code.
7. **Prefer folders to big files**; one file is fine while it stays short.
8. **Extract for meaning, not to hit a number.** No one-line wrappers just to shorten a function; a clean 5-line function beats a contorted 4-line one.

## FastAPI

```python
# app/main.py
from fastapi import FastAPI

from app.routers import users

app = FastAPI(title="Sample")
app.include_router(users.router)
```

```python
# app/routers/users.py
from fastapi import APIRouter, status

from app.dependencies import ExistingUser  # Annotated[User, Depends(existing_user)]
from app.schemas.users import User, UserCreate
from app.services.users import create_user

router = APIRouter(prefix="/users", tags=["users"])


@router.post("", status_code=status.HTTP_201_CREATED)
def post_user(data: UserCreate) -> User:
    return create_user(data)


@router.get("/{user_id}")
def read_user(user: ExistingUser) -> User:
    return user
```

```python
# app/services/users/create_user.py
from app.schemas.users import User, UserCreate
from app.services.users._store import users


def _normalize_email(email: str) -> str:  # private helper, used only here
    return email.strip().lower()


def create_user(data: UserCreate) -> User:
    email = _normalize_email(data.email)
    if any(user.email == email for user in users.values()):
        raise ValueError(f"email already registered: {email}")
    user = User(id=len(users) + 1, email=email, name=data.name.strip())
    users[user.id] = user
    return user
```

`app/services/users/__init__.py`: `from app.services.users.create_user import create_user` (one line per function) and `__all__`.

**Bad**: logic in the endpoint. Ruff reports `PLR0915 Too many statements (6 > 3)` and `PLR2004` for `50`.

```python
@router.post("/{order_id}/discount")
def apply_discount(order_id: int, total: float, code: str) -> dict:
    rate = 0.0
    if code == "VIP":
        rate = 0.2
    discounted = round(total * (1 - rate), 2)
    saved = round(total - discounted, 2)
    status = "free-shipping" if discounted > 50 else "standard"
    return {"order_id": order_id, "total": discounted, "saved": saved, "shipping": status}
```

**Fix**: the body moves to `services/orders/apply_discount.py` (literals → `consts.py`); the endpoint becomes `return apply_discount(order_id, total, code)`.

## FastMCP

```python
# app/main.py
from fastmcp import FastMCP

from app.tools import users

mcp = FastMCP("sample")
mcp.mount(users.server, namespace="users")  # tools become users_<name>; needs fastmcp>=3

# app/tools/users.py
from fastmcp import FastMCP

from app.schemas.users import User, UserCreate
from app.services.users import create_user

server = FastMCP("users")


@server.tool
def register_user(data: UserCreate) -> User:
    """Register a new user."""
    return create_user(data)
```

## When to split

- **`consts.py` → `consts/`** when it mixes unrelated groups or passes about 50 lines: one module per concept, re-exported from `consts/__init__.py`.
- **A router → a sub-package** (`routers/users/`, its `__init__.py` combining sub-routers) past about 8 endpoints or with several sub-resources.
- **May stay in one file**: a concept's schemas, `Annotated` dependency aliases, a private helper used by one service, a short `consts.py`.

## Checking it with Ruff

Root `pyproject.toml` (C901 complexity, PLR0911 returns, PLR0912 branches, PLR0913 arguments, PLR0915 statements, PLR2004 magic values):

```toml
[tool.ruff.lint]
extend-select = ["C901", "PLR0911", "PLR0912", "PLR0913", "PLR0915", "PLR2004"]
mccabe.max-complexity = 8
pylint.max-statements = 25
```

`app/routers/ruff.toml`, and the same file in `app/tools/`:

```toml
# Endpoints parse input, call one service and return: keep them thin.
extend = "../../pyproject.toml"
lint.pylint.max-statements = 3
lint.pylint.max-branches = 1
lint.mccabe.max-complexity = 2
```

Ruff uses the closest config file without merging parents, hence `extend`; `services/` keeps the root limits. `main.py` needs no strict file: `PLR0915` counts statements in functions, and a `ruff.toml` beside it would cover all of `app/`. See which config applies: `ruff check --show-settings <file>`.
