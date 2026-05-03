import argparse
import subprocess
import sys

IMAGE_NAME = "hct-202520-202610-cis-49xx-capstone-project_household-simulator:latest"
NETWORK_NAME = "hct-202520-202610-cis-49xx-capstone-project_relayer-simulator-network"
DEFAULT_RELAYER = "http://relayer:3000/energy"
DOCKERFILE_PATH = "./simulator/dev.dockerfile"  # Assuming Dockerfile is in the same directory

def run_command(cmd, description):
    """Run a shell command, exit on failure."""
    print(f">>> {description} ...")
    result = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    if result.returncode != 0:
        print(f"ERROR while {description.lower()}:")
        print(result.stderr)
        sys.exit(1)
    return result.stdout


def build_image():
    """Build Docker image if not already present."""
    # Check if image exists
    check = subprocess.run(f"docker image inspect {IMAGE_NAME} >/dev/null 2>&1", shell=True)
    if check.returncode == 0:
        print(f"Image {IMAGE_NAME} already exists. Skipping build.")
        return
    print(f"Building image {IMAGE_NAME} ...")
    run_command(f"docker build -t {IMAGE_NAME} -f {DOCKERFILE_PATH} ./simulator", "Build Docker image")


def create_network():
    """Create the required Docker network if it doesn't exist."""
    check = subprocess.run(f"docker network inspect {NETWORK_NAME} >/dev/null 2>&1", shell=True)
    if check.returncode == 0:
        print(f"Network {NETWORK_NAME} already exists.")
        return
    print(f"Creating network {NETWORK_NAME} ...")
    run_command(f"docker network create {NETWORK_NAME}", "Create network")


def run_container(household_id, household_type, relayer_url, interval):
    """Run a new container for the household."""
    container_name = f"sim_household_{household_id}"
    # Remove any existing container with same name
    subprocess.run(f"docker rm -f {container_name} >/dev/null 2>&1", shell=True)

    cmd = (
        f"docker run -d "
        f"--name {container_name} "
        f"--network {NETWORK_NAME} "
        f"-e HOUSEHOLD_ID={household_id} "
        f"-e HOUSEHOLD_TYPE={household_type} "
        f"-e RELAYER_URL={relayer_url} "
        f"-e SEND_INTERVAL_SECONDS={interval} "
        f"{IMAGE_NAME}"
    )
    run_command(cmd, f"Run container for {household_id}")
    print(f"Container '{container_name}' started successfully.")


def deploy_household_sim(household_id, household_type, relayer_url=DEFAULT_RELAYER, interval=10):
	print(f"Deploying simulator for household '{household_id}' of type '{household_type}'...")
	build_image()
	create_network()
	run_container(household_id, household_type, relayer_url, interval)


if __name__ == "__main__":
    deploy_household_sim("HH-2345", "consumer")