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

	const EnergySettlement = await ethers.getContractFactory("EnergySettlement");
	const energyTracker = await EnergySettlement.deploy();

	await energyTracker.waitForDeployment();

	const address = await energyTracker.getAddress();

	console.log("[SUCCESS] EnergySettlement deployed to:", address);

	// --- Define output directories ---
	// For Docker: use /app/outputs (if running in container)
	// For local dev: use relative paths from this script's location
  
	// 1. Mobile app output directory
	const mobileContractsDir = (() => {
		if (fs.existsSync('/app/outputs')) return '/app/outputs'; // Docker
		return path.join(__dirname, "..", "..", "mobile-app", "src", "contracts");
	})();

	// 2. Relayer output directory
	const relayerContractsDir = (() => {
		if (fs.existsSync('/app/outputs')) return '/app/outputs'; // Same Docker volume? Possibly separate
		return path.join(__dirname, "..", "..", "relayer", "src", "contracts");
	})();

	// Create directories if they don't exist
	[mobileContractsDir, relayerContractsDir].forEach(dir => {
		if (!fs.existsSync(dir)) {
			fs.mkdirSync(dir, { recursive: true });
			console.log(`[INFO] Created directory: ${dir}`);
		}
	});

	// --- Common data to save ---
	const contractAddressData = { EnergySettlement: address };
  
	// Read the compiled artifact (ABI)
	const artifactPath = path.join(__dirname, "..", "artifacts", "contracts", "EnergySettlement.sol", "EnergySettlement.json");
	const artifactData = JSON.parse(fs.readFileSync(artifactPath, "utf8"));

	// --- Save to Mobile App ---
	// Save address
	fs.writeFileSync(
		path.join(mobileContractsDir, "contract-address.json"),
		JSON.stringify(contractAddressData, null, 2)
	);
  	// Save ABI
	fs.writeFileSync(
		path.join(mobileContractsDir, "EnergySettlement.json"),
		JSON.stringify(artifactData, null, 2)
	);
	console.log(`[SUCCESS] Contract artifacts saved to mobile app: ${mobileContractsDir}`);

	// --- Save to Relayer ---
	// Save address
	fs.writeFileSync(
		path.join(relayerContractsDir, "contract-address.json"),
		JSON.stringify(contractAddressData, null, 2)
	);
	// Save ABI
	fs.writeFileSync(
		path.join(relayerContractsDir, "EnergySettlement.json"),
		JSON.stringify(artifactData, null, 2)
	);
	console.log(`[SUCCESS] Contract artifacts saved to relayer: ${relayerContractsDir}`);

	console.log("[SUCCESS] Deployment complete!");
}

main().catch((error) => {
	console.error("[ERROR] Deployment failed:", error);
	process.exitCode = 1;
});