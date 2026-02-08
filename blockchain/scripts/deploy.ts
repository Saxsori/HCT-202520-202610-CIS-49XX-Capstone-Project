import { network } from "hardhat";
import fs from "fs";
import path from "path";

import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Connect to localhost network
const { ethers } = await network.connect({
  network: "localhost",
});

async function main() {
  console.log("Deploying MessageStorage contract...");
  
  const MessageStorage = await ethers.getContractFactory("MessageStorage");
  const messageStorage = await MessageStorage.deploy();

  await messageStorage.waitForDeployment();

  const address = await messageStorage.getAddress();
  
  console.log("MessageStorage deployed to:", address);
  
  // Save the contract address and ABI for Expo
  const contractsDir = path.join(__dirname, "..", "..", "mobile-app", "contracts");
  
  if (!fs.existsSync(contractsDir)) {
    fs.mkdirSync(contractsDir, { recursive: true });
  }
  
  // Save contract address
  fs.writeFileSync(
    path.join(contractsDir, "contract-address.json"),
    JSON.stringify({ MessageStorage: address }, null, 2)
  );
  
  // Save ABI
  const artifactPath = path.join(__dirname, "..", "artifacts", "contracts", "MessageStorage.sol", "MessageStorage.json");
  const artifactData = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  
  fs.writeFileSync(
    path.join(contractsDir, "MessageStorage.json"),
    JSON.stringify(artifactData, null, 2)
  );
  
  console.log("✅ Contract address and ABI saved to mobile-app/contracts/");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});