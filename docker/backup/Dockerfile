FROM postgres:17-alpine
RUN apk add --no-cache gnupg tar tzdata
COPY sichern.sh wiederherstellen.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/sichern.sh /usr/local/bin/wiederherstellen.sh
ENTRYPOINT []
CMD ["sichern.sh", "taeglich"]
