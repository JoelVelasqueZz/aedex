import os

# Antes de importar scikit-learn: un hilo por modelo
os.environ.setdefault("OMP_NUM_THREADS", "1")
