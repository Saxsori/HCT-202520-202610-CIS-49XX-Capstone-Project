import { network } from "hardhat";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { ethers } = await network.connect({
  network: "hardhat",
});

async function main() {
  console.log("🚀 Starting deployment...");
  
  const MessageStorage = await ethers.getContractFactory("MessageStorage");
  const messageStorage = await MessageStorage.deploy();

  await messageStorage.waitForDeployment();

  const address = await messageStorage.getAddress();
  
  console.log("✅ MessageStorage deployed to:", address);
  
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
    JSON.stringify({ MessageStorage: address }, null, 2)
  );
  
  console.log("📝 Contract address saved");
  
  // Save ABI
  const artifactPath = path.join(__dirname, "..", "artifacts", "contracts", "MessageStorage.sol", "MessageStorage.json");
  const artifactData = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  
  fs.writeFileSync(
    path.join(contractsDir, "MessageStorage.json"),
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