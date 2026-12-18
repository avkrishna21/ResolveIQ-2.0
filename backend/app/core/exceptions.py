"""
Standardized exception hierarchy for ResolveIQ.
All exceptions include error codes for programmatic handling.
"""
from typing import Any


class ResolveIQError(Exception):
    """Base exception for all ResolveIQ errors."""

    def __init__(
        self,
        message: str,
        error_code: str,
        status_code: int = 500,
        details: dict[str, Any] | None = None,
    ):
        super().__init__(message)
        self.message = message
        self.error_code = error_code
        self.status_code = status_code
        self.details = details or {}

    def to_dict(self) -> dict[str, Any]:
        return {
            "error": self.error_code,
            "message": self.message,
            "details": self.details,
        }


# Configuration Errors
class ConfigurationError(ResolveIQError):
    """Raised when configuration is invalid or missing."""

    def __init__(self, message: str, details: dict[str, Any] | None = None):
        super().__init__(message, "CONFIGURATION_ERROR", 500, details)


# Validation Errors
class ValidationError(ResolveIQError):
    """Raised when request validation fails."""

    def __init__(self, message: str, field: str | None = None, details: dict[str, Any] | None = None):
        super().__init__(message, "VALIDATION_ERROR", 422, details)
        if field:
            self.details["field"] = field


# Not Found Errors
class NotFoundError(ResolveIQError):
    """Raised when a resource is not found."""

    def __init__(self, resource: str, identifier: str, details: dict[str, Any] | None = None):
        super().__init__(
            f"{resource} not found: {identifier}",
            "NOT_FOUND",
            404,
            details,
        )
        self.details["resource"] = resource
        self.details["identifier"] = identifier


# External Service Errors
class ExternalServiceError(ResolveIQError):
    """Raised when an external service (Hindsight, Groq) fails."""

    def __init__(
        self,
        service: str,
        message: str,
        status_code: int = 502,
        details: dict[str, Any] | None = None,
    ):
        super().__init__(
            f"{service} error: {message}",
            "EXTERNAL_SERVICE_ERROR",
            status_code,
            details,
        )
        self.details["service"] = service


class HindsightError(ExternalServiceError):
    """Hindsight-specific errors."""

    def __init__(self, message: str, status_code: int = 502, details: dict[str, Any] | None = None):
        super().__init__("Hindsight", message, status_code, details)
        self.error_code = "HINDSIGHT_ERROR"


class GroqError(ExternalServiceError):
    """Groq-specific errors."""

    def __init__(self, message: str, status_code: int = 502, details: dict[str, Any] | None = None):
        super().__init__("Groq", message, status_code, details)
        self.error_code = "GROQ_ERROR"


class GroqTimeoutError(GroqError):
    """Groq request timeout."""

    def __init__(self, timeout: float):
        super().__init__(f"Request timed out after {timeout}s", 504)
        self.error_code = "GROQ_TIMEOUT"


class GroqRateLimitError(GroqError):
    """Groq rate limit exceeded."""

    def __init__(self, retry_after: int | None = None):
        details = {"retry_after": retry_after} if retry_after else None
        super().__init__("Rate limit exceeded", 429, details)
        self.error_code = "GROQ_RATE_LIMIT"


# Business Logic Errors
class BusinessLogicError(ResolveIQError):
    """Raised when business rules are violated."""

    def __init__(self, message: str, error_code: str, details: dict[str, Any] | None = None):
        super().__init__(message, error_code, 400, details)


class NoEvidenceError(BusinessLogicError):
    """Raised when Hindsight returns no evidence for investigation."""

    def __init__(self, query: str):
        super().__init__(
            "No relevant historical evidence found in Hindsight for the given query.",
            "NO_EVIDENCE",
            {"query": query},
        )


class InvestigationError(BusinessLogicError):
    """Raised when investigation cannot proceed."""

    def __init__(self, message: str, details: dict[str, Any] | None = None):
        super().__init__(message, "INVESTIGATION_ERROR", details)


# Authentication/Authorization Errors
class AuthenticationError(ResolveIQError):
    """Raised when authentication fails."""

    def __init__(self, message: str = "Authentication required", details: dict[str, Any] | None = None):
        super().__init__(message, "AUTHENTICATION_ERROR", 401, details)


class AuthorizationError(ResolveIQError):
    """Raised when authorization fails."""

    def __init__(self, message: str = "Insufficient permissions", details: dict[str, Any] | None = None):
        super().__init__(message, "AUTHORIZATION_ERROR", 403, details)


# Rate Limiting
class RateLimitError(ResolveIQError):
    """Raised when rate limit is exceeded."""

    def __init__(self, retry_after: int, details: dict[str, Any] | None = None):
        super().__init__(
            f"Rate limit exceeded. Try again in {retry_after}s.",
            "RATE_LIMIT_EXCEEDED",
            429,
            details or {"retry_after": retry_after},
        )


# Database Errors
class DatabaseError(ResolveIQError):
    """Database operation errors."""

    def __init__(self, message: str, details: dict[str, Any] | None = None):
        super().__init__(message, "DATABASE_ERROR", 500, details)


class RecordNotFoundError(DatabaseError):
    """Record not found in database."""

    def __init__(self, table: str, identifier: str):
        super().__init__(
            f"Record not found in {table}: {identifier}",
            {"table": table, "identifier": identifier},
        )
        self.error_code = "RECORD_NOT_FOUND"
        self.status_code = 404