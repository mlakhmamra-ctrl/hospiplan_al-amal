from rest_framework.views import exception_handler
from rest_framework.response import Response
from rest_framework import status
from django.core.exceptions import ValidationError as DjangoValidationError


def custom_exception_handler(exc, context):
    # Convertit les ValidationError Django en 409 lisibles
    if isinstance(exc, DjangoValidationError):
        messages = exc.messages if hasattr(exc, 'messages') else [str(exc)]
        return Response(
            {'error': 'Contrainte(s) dure(s) violée(s)', 'violations': messages},
            status=status.HTTP_409_CONFLICT,
        )

    response = exception_handler(exc, context)
    return response
