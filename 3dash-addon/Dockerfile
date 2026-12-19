FROM node:22-alpine

# www/ and server.mjs are built with `npm run build:addon` and committed, so
# the Home Assistant machine does not have to compile anything.
COPY app /app
CMD ["node", "/app/server.mjs"]
