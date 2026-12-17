FROM postgres:16-alpine
RUN apk add --no-cache age aws-cli coreutils util-linux bash
COPY scripts/backup.sh /usr/local/bin/backup.sh
USER postgres
ENTRYPOINT ["bash", "/usr/local/bin/backup.sh"]
