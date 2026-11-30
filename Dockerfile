FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-compile -r requirements.txt \
    && addgroup --system autorent \
    && adduser --system --ingroup autorent --no-create-home autorent

COPY --chown=autorent:autorent . ./
RUN chown autorent:autorent /app

USER autorent
EXPOSE 8000
CMD ["/bin/sh", "deploy/start.sh"]
