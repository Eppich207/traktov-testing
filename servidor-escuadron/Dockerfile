FROM python:3.13-alpine
COPY relay.py /relay.py
USER nobody
EXPOSE 8790
HEALTHCHECK CMD wget -qO- http://127.0.0.1:8790/salud || exit 1
CMD ["python", "-u", "/relay.py"]
