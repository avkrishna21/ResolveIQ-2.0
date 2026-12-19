# Stage 1: Build React frontend
FROM node:22-alpine AS frontend-build

WORKDIR /app

COPY frontend/package*.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build


# Stage 2: Combined production runtime
FROM python:3.12-slim AS production

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV PORT=8080

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    nginx \
    supervisor \
    gettext-base \
    && rm -rf /var/lib/apt/lists/* \
    && rm -f /etc/nginx/sites-enabled/default

# Install backend dependencies
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# Copy FastAPI application
COPY backend/config.py backend/memory.py backend/main.py ./

# Copy compiled frontend
COPY --from=frontend-build /app/dist /usr/share/nginx/html

# Production configuration
COPY deploy/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY deploy/supervisord.conf /etc/supervisor/conf.d/resolveiq.conf
COPY deploy/start.sh /usr/local/bin/start-resolveiq

RUN chmod +x /usr/local/bin/start-resolveiq

EXPOSE 8080

CMD ["/usr/local/bin/start-resolveiq"]
