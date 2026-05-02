FROM python:3.11-slim

WORKDIR /app

# Install requests library
RUN pip install requests

# Copy the simulation script
COPY energy_simulator.py .

# Run the script
CMD ["python", "-u", "energy_simulator.py"]