import { network } from "hardhat";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { ethers } = await network.connect({
  network: "docker",
});

async function main() {
  console.log("🚀 Starting deployment...");
  
  const EnergyTracker = await ethers.getContractFactory("EnergyTracker");
  const energyTracker = await EnergyTracker.deploy();

  await energyTracker.waitForDeployment();

  const address = await energyTracker.getAddress();
  
  console.log("✅ EnergyTracker deployed to:", address);
  
  // Check if outputs directory exists (for Docker volume mount)
  const contractsDir = fs.existsSync('/app/outputs') 
    ? '/app/outputs'  // Docker
    : path.join(__dirname, "..", "..", "mobile-app", "src", "contracts"); // Local
  
  if (!fs.existsSync(contractsDir)) {
    fs.mkdirSync(contractsDir, { recursive: true });
  }
  
  // Save contract address
  fs.writeFileSync(
    path.join(contractsDir, "contract-address.json"),
    JSON.stringify({ EnergyTracker: address }, null, 2)
  );
  
  console.log("📝 Contract address saved");
  
  // Save ABI
  const artifactPath = path.join(__dirname, "..", "artifacts", "contracts", "EnergyTracker.sol", "EnergyTracker.json");
  const artifactData = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  
  fs.writeFileSync(
    path.join(contractsDir, "EnergyTracker.json"),
    JSON.stringify(artifactData, null, 2)
  );
  
  console.log("📝 Contract ABI saved");
  console.log("✅ Deployment complete!");
  console.log(`📍 Contract files available at: ${contractsDir}`);
}

main().catch((error) => {
  console.error("❌ Deployment failed:", error);
  process.exitCode = 1;
});