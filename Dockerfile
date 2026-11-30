FROM node:20-alpine
WORKDIR /app
COPY index.html manifest.webmanifest sw.js ./
COPY css ./css
COPY js ./js
COPY data ./data
COPY img ./img
COPY icons ./icons
COPY fonts ./fonts
COPY projekty ./projekty
COPY server ./server
ENV PORT=8080 DATA_DIR=/data
VOLUME /data
EXPOSE 8080
USER node
CMD ["node", "server/server.js"]
