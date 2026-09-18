from pathlib import Path

from django.http import FileResponse


def spa_index(_request):
    """Serve the React entry point for client-side routes in production."""
    index_file = Path(__file__).resolve().parent.parent / 'frontend_dist' / 'index.html'
    return FileResponse(index_file.open('rb'), content_type='text/html')
