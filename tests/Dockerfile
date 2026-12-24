# The pretended game for tests/panel.php. docker build -t byteprint-echo-test:1 tests
FROM python:3.13-alpine
RUN apk add --no-cache bash && adduser -D -h /home/container container
COPY echo.py /echo.py
USER container
ENV USER=container HOME=/home/container PYTHONUNBUFFERED=1
WORKDIR /home/container
CMD ["python", "/echo.py"]
