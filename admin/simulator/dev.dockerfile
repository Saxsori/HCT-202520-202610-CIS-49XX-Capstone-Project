FROM python:3.11-slim

WORKDIR /app

RUN pip install --no-cache-dir requests demandlib==0.2.2 

COPY household_simulator.py .

CMD ["python", "-u", "household_simulator.py"]
