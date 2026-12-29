from django.conf import settings
from django.http import FileResponse, Http404


def spa_index(_request):
    """Page de l'interface React, pour toutes les adresses gérées par le navigateur."""
    index_file = settings.FRONTEND_DIST / 'index.html'
    if not index_file.exists():
        raise Http404("L'interface est servie par un autre serveur (Nginx ou Vite).")
    return FileResponse(index_file.open('rb'), content_type='text/html')
