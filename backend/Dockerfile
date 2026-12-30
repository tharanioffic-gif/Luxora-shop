FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

RUN useradd --system --no-create-home luxora \
    && mkdir -p uploads private_uploads \
    && chown -R luxora uploads private_uploads
USER luxora

EXPOSE 8000

# Migrate and seed once, then serve. Both steps are safe to repeat.
# Keep one worker: rate limits and the maintenance job live in the process.
CMD ["sh", "-c", "alembic upgrade head && python -m app.seed && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
