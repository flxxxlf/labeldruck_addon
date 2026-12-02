ARG BUILD_FROM=ghcr.io/home-assistant/amd64-base:3.21
FROM ${BUILD_FROM}

# Python, Poppler (pdftoppm für pdf2image) und CUPS-Client (lp/lpstat)
RUN apk add --no-cache \
        python3 \
        py3-pip \
        poppler-utils \
        cups-client

# Pillow und pillow-heif kommen als fertige musl-Wheels (kein Kompilieren nötig)
COPY requirements.txt /tmp/requirements.txt
RUN pip3 install --no-cache-dir --break-system-packages -r /tmp/requirements.txt \
    && rm /tmp/requirements.txt

COPY app /app
COPY run.sh /run.sh
RUN chmod a+x /run.sh

WORKDIR /app
CMD [ "/run.sh" ]
