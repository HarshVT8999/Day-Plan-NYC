from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.domain.errors import DomainError

STATUS_BY_CODE = {
    "VALIDATION_ERROR": 422,
    "MISSING_COORDINATES": 422,
    "LIMIT_EXCEEDED": 422,
    "MIDNIGHT_CROSSING": 422,
    "UNAUTHENTICATED": 401,
    "CONFLICT": 409,
    "PROVIDER_FAILURE": 502,
}


def error_body(code: str, message: str, details: list[object] | None = None) -> dict[str, object]:
    return {
        "error": {
            "code": code,
            "message": message,
            "details": details if details is not None else [],
        }
    }


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(DomainError)
    async def handle_domain_error(_request: Request, exc: DomainError) -> JSONResponse:
        status = STATUS_BY_CODE.get(exc.code, 422)
        return JSONResponse(status_code=status, content=error_body(exc.code, exc.message, exc.details))

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _request: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content=error_body(
                "VALIDATION_ERROR",
                "The request body is invalid.",
                list(exc.errors()),
            ),
        )
