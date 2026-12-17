"""
config.py - loads settings from the .env file and checks them.

What it does:
  1. Reads backend/.env (it never writes to it).
  2. Checks that every required key is present and not still a placeholder.
  3. Stops with a clear error message if something is wrong.

It NEVER prints secret values. Error messages name the key, not its value.
"""

import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

from dotenv import load_dotenv

# Always load the .env that sits next to this file, no matter where you run Python from.
ENV_PATH = Path(__file__).resolve().parent / ".env"
load_dotenv(ENV_PATH)

# Text that usually means "I haven't filled this in yet".
PLACEHOLDER_HINTS = ("your", "placeholder", "changeme", "replace", "xxx", "<", "todo")


class ConfigError(Exception):
    """Raised when a setting in .env is missing or invalid."""


def _looks_like_placeholder(value: str) -> bool:
    lowered = value.lower()
    return any(lowered.startswith(hint) or hint in lowered for hint in PLACEHOLDER_HINTS)


def _require(name: str) -> str:
    """Return the value of a required setting, or raise ConfigError. Never reveals the value."""
    value = (os.getenv(name) or "").strip()
    if not value:
        raise ConfigError(f"{name} is missing or empty in {ENV_PATH}")
    if _looks_like_placeholder(value):
        raise ConfigError(f"{name} still looks like a placeholder. Put the real value in {ENV_PATH} and save the file.")
    return value


@dataclass(frozen=True)
class Settings:
    hindsight_api_key: str
    hindsight_base_url: str
    hindsight_bank_id: str
    # Separate bank for saved investigation reports. Never the incident bank, so
    # stored reports can never come back from recall as incident evidence.
    hindsight_investigations_bank_id: str
    groq_api_key: str | None  # optional for now - only memory features are built so far

    def __repr__(self) -> str:
        # Prevent accidental secret leaks if someone prints the settings object.
        return (
            f"Settings(hindsight_base_url={self.hindsight_base_url!r}, "
            f"hindsight_bank_id={self.hindsight_bank_id!r}, "
            f"hindsight_investigations_bank_id={self.hindsight_investigations_bank_id!r}, "
            f"hindsight_api_key=<hidden>, groq_api_key={'<set>' if self.groq_api_key else None})"
        )


def load_settings() -> Settings:
    """Read and validate all settings. Raises ConfigError with a helpful message on problems."""
    base_url = _require("HINDSIGHT_BASE_URL").rstrip("/")
    parsed = urlparse(base_url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ConfigError("HINDSIGHT_BASE_URL must look like https://api.hindsight.ai")

    # Groq is not used yet, so it is optional. If it is set, it must be a real key.
    groq_key = (os.getenv("GROQ_API_KEY") or "").strip() or None
    if groq_key and (_looks_like_placeholder(groq_key) or not groq_key.startswith("gsk_")):
        raise ConfigError("GROQ_API_KEY is set but does not look like a real Groq key (they start with 'gsk_').")

    bank_id = _require("HINDSIGHT_BANK_ID")
    # Optional. Defaults to "<HINDSIGHT_BANK_ID>-investigations".
    investigations_bank_id = (os.getenv("HINDSIGHT_INVESTIGATIONS_BANK_ID") or "").strip() or f"{bank_id}-investigations"
    if investigations_bank_id == bank_id:
        raise ConfigError("HINDSIGHT_INVESTIGATIONS_BANK_ID must be different from HINDSIGHT_BANK_ID.")

    return Settings(
        hindsight_api_key=_require("HINDSIGHT_API_KEY"),
        hindsight_base_url=base_url,
        hindsight_bank_id=bank_id,
        hindsight_investigations_bank_id=investigations_bank_id,
        groq_api_key=groq_key,
    )


if __name__ == "__main__":
    # Run `python config.py` to check your .env without starting the server.
    try:
        s = load_settings()
    except ConfigError as e:
        print(f"CONFIG ERROR: {e}")
        raise SystemExit(1)
    print("Config OK:", s)  # uses the safe __repr__ above - no secrets printed
