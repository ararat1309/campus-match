FROM node:22-slim AS frontend
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web ./
COPY src/campus/data /src/campus/data
RUN npm run build

FROM python:3.11-slim
WORKDIR /app
COPY requirements.lock ./
RUN pip install --no-cache-dir --require-hashes -r requirements.lock
COPY src ./src
COPY --from=frontend /web/dist ./web/dist
COPY migrations ./migrations
COPY scripts ./scripts
COPY alembic.ini ./
ENV PYTHONPATH=/app/src
ENV CAMPUS_VERIFICATION_DIRECTORY=/var/lib/campus/verification
ENV CAMPUS_PROFILE_PHOTO_DIRECTORY=/var/lib/campus/photos
RUN useradd --uid 10001 --create-home campus \
    && mkdir -p /var/lib/campus/verification /var/lib/campus/photos \
    && chown campus:campus /var/lib/campus/verification /var/lib/campus/photos \
    && chmod 700 /var/lib/campus/verification /var/lib/campus/photos
USER campus
EXPOSE 8000
CMD ["uvicorn", "campus.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
