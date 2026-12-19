FROM python:3.12-slim
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
 && useradd -r app && mkdir /modelos && chown app /modelos
COPY app ./app
USER app
# Un hilo por modelo: el paralelismo lo pone el backtest (ML_PROCESOS)
ENV PYTHONUNBUFFERED=1 OMP_NUM_THREADS=1
EXPOSE 3000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "3000"]
