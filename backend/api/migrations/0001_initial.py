"""
Migration Phase 2 — HospiPlan
 
STRATÉGIE : tous les modèles pointent sur les tables créées en Phase 1
via db_table = '<nom_table>'. Django n'a PAS besoin de les recréer.

On utilise managed=False dans les Meta pour que Django ne touche pas
aux tables existantes. Cette migration est donc quasi-vide : elle ne
fait qu'enregistrer l'état initial dans django_migrations.

Si vous partez d'une base NEUVE (sans la Phase 1), lancez d'abord :
    psql -U postgres -d hospiplan -f schema_phase1.sql
puis :
    python manage.py migrate
"""
from django.db import migrations


class Migration(migrations.Migration):

    initial = True
    dependencies = []
    operations = []   # Rien à faire : les tables existent déjà
