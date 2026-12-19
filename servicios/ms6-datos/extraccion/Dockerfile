# Extractor de gacetas: se usa a mano cuando hay una gaceta nueva; no va en docker compose.
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY extraer.py .
USER 1000
ENTRYPOINT ["python", "/app/extraer.py"]
