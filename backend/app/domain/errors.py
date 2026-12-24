from typing import Any


class DomainError(Exception):
    """A domain or request-contract violation with a stable API code."""

    def __init__(
        self,
        code: str,
        message: str,
        details: list[Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details if details is not None else []
