FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3-venv ca-certificates && python3 -m venv /opt/vod && /opt/vod/bin/pip install --no-cache-dir yt-dlp && ln -s /opt/vod/bin/yt-dlp /usr/local/bin/yt-dlp && rm -rf /var/lib/apt/lists/* && mkdir -p /app/data && chown node /app/data
WORKDIR /app
COPY . .
USER node
ENV BIND=0.0.0.0
CMD ["node","server.js"]
