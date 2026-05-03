FROM python:3.11-slim

WORKDIR /app

RUN pip install requests

COPY household_simulator.py .

CMD ["python", "-u", "household_simulator.py"]
