import { network } from "hardhat";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { ethers } = await network.connect({
	network: "docker",
});

const ADDRESS_FILE = fs.existsSync("/app/outputs")
	? "/app/outputs/relayer/contract-address.json"
	: path.join(__dirname, "..", "..", "relayer", "src", "contracts", "contract-address.json");

async function alreadyDeployed(): Promise<boolean> {
	if (process.env.FORCE_REDEPLOY === "true") return false;
	if (!fs.existsSync(ADDRESS_FILE)) return false;

	try {
		const addresses = JSON.parse(fs.readFileSync(ADDRESS_FILE, "utf8"));
		const names = ["EnergyToken", "PaymentToken", "EnergySettlement", "EnergyMintAttestor"];

		for (const name of names) {
			const address = addresses[name];
			if (!address) return false;
			const code = await ethers.provider.getCode(address);
			if (code === "0x") return false; // chain was wiped, redeploy
		}
		return true;
	} catch {
		return false;
	}
}

async function deployToken() {
	console.log("🚀 Starting token deployment...");

	const Token = await ethers.getContractFactory("EnergyToken");
	const initialSupply = ethers.parseUnits("1", 18); // 1 kW with 18 decimals
	const maxSupply = ethers.parseUnits("20000", 18); // 20,000 kW with 18 decimals
	const token = await Token.deploy(initialSupply, maxSupply);

	await token.waitForDeployment();

	const address = await token.getAddress();

	console.log("[SUCCESS] EnergyToken deployed to:", address);
	return address;
}

async function deploySettlement(paymentTokenAddress: string, tokenAddress: string) {
	console.log("🚀 Starting settlement deployment...");
	const energyhubAddress = process.env.WALLET_ADDRESS_R;

	const EnergySettlement = await ethers.getContractFactory("EnergySettlement");
	const energySettlement = await EnergySettlement.deploy(energyhubAddress, paymentTokenAddress, tokenAddress);

	await energySettlement.waitForDeployment();

	const address = await energySettlement.getAddress();

	console.log("[SUCCESS] EnergySettlement deployed to:", address);
	return address;
}

async function deployMintAttestor(tokenAddress: string) {
	console.log("🚀 Starting mint Attestor deployment...");
	
	const attestors = [
		process.env.WALLET_ADDRESS_R,
		process.env.WALLET_ADDRESS_1,
		process.env.WALLET_ADDRESS_2,
		process.env.WALLET_ADDRESS_3,
	].filter(Boolean);

	if (attestors.length < 2) {
		throw new Error("At least two valid attestor addresses are required.");
	}

	const threshold = 2;
	const EnergyMintAttestor = await ethers.getContractFactory("EnergyMintAttestor");
	const energyMintAttestor = await EnergyMintAttestor.deploy(tokenAddress, attestors, threshold);

	await energyMintAttestor.waitForDeployment();

	const address = await energyMintAttestor.getAddress();

	console.log("[SUCCESS] EnergyMintAttestor deployed to:", address);
	return address;
}

async function deployPaymentToken() {
	console.log("🚀 Starting payment token deployment...")
	const PaymentToken = await ethers.getContractFactory("PaymentToken");
	const paymentToken = await PaymentToken.deploy();

	await paymentToken.waitForDeployment();

	const address = await paymentToken.getAddress();

	console.log("[SUCCESS] PaymentToken deployed to:", address);
	return address;
}

async function changeOwnership(tokenAddress: string, mintAttestorAddress: string) {
	console.log(`🚀 Changing ownership of energy token to mint Attestor: ${mintAttestorAddress}`);

	const Token = await ethers.getContractFactory("EnergyToken");
	const token = Token.attach(tokenAddress);

	const tx = await token.transferOwnership(mintAttestorAddress);
	await tx.wait();

	console.log("[SUCCESS] Ownership changed to:", mintAttestorAddress);
}

async function main() {
	console.log("🚀 Starting deployment...");

	if (await alreadyDeployed()) {
		console.log("[SKIP] Contracts already deployed on this chain, nothing to do.");
		return;
	}
	const tokenAddress = await deployToken();
	const paymentTokenAddress = await deployPaymentToken();
	const settlementAddress = await deploySettlement(paymentTokenAddress, tokenAddress);
	const mintAttestorAddress = await deployMintAttestor(tokenAddress);

	await changeOwnership(tokenAddress, mintAttestorAddress);

	// --- Define output directories ---
	// For Docker: use /app/outputs (if running in container)
	// For local dev: use relative paths from this script's location
  
	const mobileContractsDir = (() => {
		const dockerPath = '/app/outputs/mobile';
		if (fs.existsSync('/app/outputs')) return dockerPath;
		return path.join(__dirname, "..", "..", "mobile-app", "src", "contracts");
	})();

	const energyhubContractsDir = (() => {
		const dockerPath = '/app/outputs/energy-hub';
		if (fs.existsSync('/app/outputs')) return dockerPath;
		return path.join(__dirname, "..", "..", "energy-hub", "src", "contracts");
	})();

	const attestorsContractsDir = (() => {
		const dockerPath = '/app/outputs/attestors';
		if (fs.existsSync('/app/outputs')) return dockerPath;
		return path.join(__dirname, "..", "..", "attestors", "src", "contracts");
	})();

	const adminContractsDir = (() => {
		const dockerPath = '/app/outputs/admin';
		if (fs.existsSync('/app/outputs')) return dockerPath;
		return path.join(__dirname, "..", "..", "admin", "contracts");
	})();

	const e2eContractsDir = (() => {
		const dockerPath = '/app/outputs/e2e';
		if (fs.existsSync('/app/outputs')) return dockerPath;
		return path.join(__dirname, "..", "..", "e2e", "p2p-et", "contracts");
	})();

	const relayerContractsDir = (() => {
		const dockerPath = '/app/outputs/relayer';
		if (fs.existsSync('/app/outputs')) return dockerPath;
		return path.join(__dirname, "..", "..", "relayer", "src", "contracts");
	})();

	// Create directories if they don't exist
	[mobileContractsDir, energyhubContractsDir, attestorsContractsDir, adminContractsDir, e2eContractsDir, relayerContractsDir].forEach(dir => {
		if (!fs.existsSync(dir)) {
			fs.mkdirSync(dir, { recursive: true });
			console.log(`[INFO] Created directory: ${dir}`);
		}
	});

	// --- Common data to save ---
	const contractAddressData = { EnergySettlement: settlementAddress, EnergyToken: tokenAddress, EnergyMintAttestor: mintAttestorAddress, PaymentToken: paymentTokenAddress };
  
	// Read the compiled artifact (ABI)
	const settlementArtifactPath = path.join(__dirname, "..", "artifacts", "contracts", "EnergySettlement.sol", "EnergySettlement.json");
	const settlementArtifactData = JSON.parse(fs.readFileSync(settlementArtifactPath, "utf8"));

	// Read the compiled artifact (ABI) for the EnergyToken
	const tokenArtifactPath = path.join(__dirname, "..", "artifacts", "contracts", "EnergyToken.sol", "EnergyToken.json");
	const tokenArtifactData = JSON.parse(fs.readFileSync(tokenArtifactPath, "utf8"));

	// Read the compiled artifact (ABI) for the EnergyMintAttestor
	const mintAttestorArtifactPath = path.join(__dirname, "..", "artifacts", "contracts", "EnergyMintAttestor.sol", "EnergyMintAttestor.json");
	const mintAttestorArtifactData = JSON.parse(fs.readFileSync(mintAttestorArtifactPath, "utf8"));
	

	// Read the compiled artifact (ABI) for the PaymentToken
	const paymentTokenArtifactPath = path.join(__dirname, "..", "artifacts", "contracts", "PaymentToken.sol", "PaymentToken.json");
	const paymentTokenArtifactData = JSON.parse(fs.readFileSync(paymentTokenArtifactPath, "utf8"));


	// --- Save to Mobile App ---
	// Save address
	fs.writeFileSync(
		path.join(mobileContractsDir, "contract-address.json"),
		JSON.stringify(contractAddressData, null, 2)
	);

  	// Save ABI for EnergySettlement
	fs.writeFileSync(
		path.join(mobileContractsDir, "EnergySettlement.json"),
		JSON.stringify(settlementArtifactData, null, 2)
	);

	// Save ABI for EnergyMintAttestor
	fs.writeFileSync(
		path.join(mobileContractsDir, "EnergyMintAttestor.json"),
		JSON.stringify(mintAttestorArtifactData, null, 2)
	);

	// Save ABI for EnergyToken
	fs.writeFileSync(
		path.join(mobileContractsDir, "EnergyToken.json"),
		JSON.stringify(tokenArtifactData, null, 2)
	);

	// Save ABI for PaymentToken
	fs.writeFileSync(
		path.join(mobileContractsDir, "PaymentToken.json"),
		JSON.stringify(paymentTokenArtifactData, null, 2)
	);
	console.log(`[SUCCESS] Contract artifacts saved to mobile app: ${mobileContractsDir}`);


	// --- Save to EnergyHub ---
	// Save address
	fs.writeFileSync(
		path.join(energyhubContractsDir, "contract-address.json"),
		JSON.stringify(contractAddressData, null, 2)
	);

	// Save ABI for EnergyMintAttestor
	fs.writeFileSync(
		path.join(energyhubContractsDir, "EnergyMintAttestor.json"),
		JSON.stringify(mintAttestorArtifactData, null, 2)
	);

	// Save ABI for EnergyToken
	fs.writeFileSync(
		path.join(energyhubContractsDir, "EnergyToken.json"),
		JSON.stringify(tokenArtifactData, null, 2)
	);

	// Save ABI for EnergySettlement
	fs.writeFileSync(
		path.join(energyhubContractsDir, "EnergySettlement.json"),
		JSON.stringify(settlementArtifactData, null, 2)
	);

	// Save ABI for PaymentToken
	fs.writeFileSync(
		path.join(energyhubContractsDir, "PaymentToken.json"),
		JSON.stringify(paymentTokenArtifactData, null, 2)
	);
	console.log(`[SUCCESS] Contract artifacts saved to energyhub: ${energyhubContractsDir}`);


	// --- Save to Attestors ---
	// Save address
	fs.writeFileSync(
		path.join(attestorsContractsDir, "contract-address.json"),
		JSON.stringify(contractAddressData, null, 2)
	);

	// Save ABI for EnergyMintAttestor
	fs.writeFileSync(
		path.join(attestorsContractsDir, "EnergyMintAttestor.json"),
		JSON.stringify(mintAttestorArtifactData, null, 2)
	);

	// Save ABI for EnergyToken
	fs.writeFileSync(
		path.join(attestorsContractsDir, "EnergyToken.json"),
		JSON.stringify(tokenArtifactData, null, 2)
	);

	// Save ABI for EnergySettlement
	fs.writeFileSync(
		path.join(attestorsContractsDir, "EnergySettlement.json"),
		JSON.stringify(settlementArtifactData, null, 2)
	);

	// Save ABI for PaymentToken
	fs.writeFileSync(
		path.join(attestorsContractsDir, "PaymentToken.json"),
		JSON.stringify(paymentTokenArtifactData, null, 2)
	);
	console.log(`[SUCCESS] Contract artifacts saved to attestors: ${attestorsContractsDir}`);


	// --- Save to Admin ---
	// Save address
	fs.writeFileSync(
		path.join(adminContractsDir, "contract-address.json"),
		JSON.stringify(contractAddressData, null, 2)
	);

	// Save ABI for EnergyMintAttestor
	fs.writeFileSync(
		path.join(adminContractsDir, "EnergyMintAttestor.json"),
		JSON.stringify(mintAttestorArtifactData, null, 2)
	);

	// Save ABI for EnergyToken
	fs.writeFileSync(
		path.join(adminContractsDir, "EnergyToken.json"),
		JSON.stringify(tokenArtifactData, null, 2)
	);

	// Save ABI for EnergySettlement
	fs.writeFileSync(
		path.join(adminContractsDir, "EnergySettlement.json"),
		JSON.stringify(settlementArtifactData, null, 2)
	);

	// Save ABI for PaymentToken
	fs.writeFileSync(
		path.join(adminContractsDir, "PaymentToken.json"),
		JSON.stringify(paymentTokenArtifactData, null, 2)
	);

	console.log(`[SUCCESS] Contract artifacts saved to admin: ${adminContractsDir}`);


	// --- Save to E2E ---
	// Save address
	fs.writeFileSync(
		path.join(e2eContractsDir, "contract-address.json"),
		JSON.stringify(contractAddressData, null, 2)
	);

	// Save ABI for EnergyMintAttestor
	fs.writeFileSync(
		path.join(e2eContractsDir, "EnergyMintAttestor.json"),
		JSON.stringify(mintAttestorArtifactData, null, 2)
	);

	// Save ABI for EnergyToken
	fs.writeFileSync(
		path.join(e2eContractsDir, "EnergyToken.json"),
		JSON.stringify(tokenArtifactData, null, 2)
	);

	// Save ABI for EnergySettlement
	fs.writeFileSync(
		path.join(e2eContractsDir, "EnergySettlement.json"),
		JSON.stringify(settlementArtifactData, null, 2)
	);

	// Save ABI for PaymentToken
	fs.writeFileSync(
		path.join(e2eContractsDir, "PaymentToken.json"),
		JSON.stringify(paymentTokenArtifactData, null, 2)
	);

	console.log(`[SUCCESS] Contract artifacts saved to e2e: ${e2eContractsDir}`);

	// -- Save to Relayer --
	// Save address
	fs.writeFileSync(
		path.join(relayerContractsDir, "contract-address.json"),
		JSON.stringify(contractAddressData, null, 2)
	);

	// Save ABI for EnergyMintAttestor
	fs.writeFileSync(
		path.join(relayerContractsDir, "EnergyMintAttestor.json"),
		JSON.stringify(mintAttestorArtifactData, null, 2)
	);

	// Save ABI for EnergyToken
	fs.writeFileSync(
		path.join(relayerContractsDir, "EnergyToken.json"),
		JSON.stringify(tokenArtifactData, null, 2)
	);

	// Save ABI for EnergySettlement
	fs.writeFileSync(
		path.join(relayerContractsDir, "EnergySettlement.json"),
		JSON.stringify(settlementArtifactData, null, 2)
	);

	// Save ABI for PaymentToken
	fs.writeFileSync(
		path.join(relayerContractsDir, "PaymentToken.json"),
		JSON.stringify(paymentTokenArtifactData, null, 2)
	);

	console.log("[SUCCESS] Deployment complete!");
}

main().catch((error) => {
	console.error("[ERROR] Deployment failed:", error);
	process.exitCode = 1;
});