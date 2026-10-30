import subprocess
import sys
from core.config import settings

class DeploymentApplication:
 
    def __init__(self):
        self.docker = DockerManager()
 
    def deploy(self, household_id, household_type, relayer_url=None, interval=30):
        print(f"Deploying '{household_id}' ({household_type})...")
 
        self.docker.build_image()
        self.docker.create_network()
        self.docker.run_container(
            household_id,
            household_type,
            relayer_url or DockerManager.DEFAULT_RELAYER,
            interval,
        )
 
 
class DockerManager:
    IMAGE_NAME = "hct-202520-202610-cis-49xx-capstone-project_household-simulator:latest"
    NETWORK_NAME = "hct-202520-202610-cis-49xx-capstone-project_relayer-simulator-network"
    DOCKERFILE_PATH = "./simulator/dev.dockerfile"
    DEFAULT_RELAYER = f"{settings.RELAYER_URL_DOCKER}/energy"
 
    def _run(self, cmd, description):
        print(f">>> {description} ...")
        result = subprocess.run(cmd, shell=True, capture_output=True, text=True)
 
        if result.returncode != 0:
            print(result.stderr)
            sys.exit(1)
 
        return result.stdout
 
    def build_image(self):
        check = subprocess.run(
            f"docker image inspect {self.IMAGE_NAME} >/dev/null 2>&1",
            shell=True,
        )
 
        if check.returncode == 0:
            print("Image already exists. Skipping build.")
            return
 
        self._run(
            f"docker build -t {self.IMAGE_NAME} -f {self.DOCKERFILE_PATH} ./simulator",
            "Build Docker image",
        )
 
    def create_network(self):
        check = subprocess.run(
            f"docker network inspect {self.NETWORK_NAME} >/dev/null 2>&1",
            shell=True,
        )
 
        if check.returncode == 0:
            print("Network already exists.")
            return
 
        self._run(
            f"docker network create {self.NETWORK_NAME}",
            "Create Docker network",
        )
 
    def run_container(self, household_id, household_type, relayer_url, interval):
        container_name = f"sim_household_{household_id}"
 
        subprocess.run(
            f"docker rm -f {container_name} >/dev/null 2>&1",
            shell=True,
        )
 
        args = [
            "docker",
            "run",
            "-d",
            "--name",
            container_name,
            "--network",
            self.NETWORK_NAME,
            "-e",
            f"HOUSEHOLD_ID={household_id}",
            "-e",
            f"HOUSEHOLD_TYPE={household_type}",
            "-e",
            f"RELAYER_URL_DOCKER={relayer_url}",
            "-e",
            f"SEND_INTERVAL_SECONDS={interval}",
            self.IMAGE_NAME,
			# add always restart policy to ensure the container restarts on failure or system reboot
			"--restart",
			"always"
        ]

        result = subprocess.run(args, capture_output=True, text=True)
        if result.returncode != 0:
            print(result.stderr)
            sys.exit(1)

        print(f"Container '{container_name}' started successfully.")
 
 
def deploy_household_sim(
    household_id,
    household_type,
    relayer_url=None,
    interval=30,
):
    app = DeploymentApplication()
    app.deploy(
        household_id=household_id,
        household_type=household_type,
        relayer_url=relayer_url,
        interval=interval,
    )
 
 
def main():
    print("Starting deployment...")
 
    deploy_household_sim(
        household_id="HH-2345",
        household_type="consumer",
    )
 
 
if __name__ == "__main__":
    main()
 