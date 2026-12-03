import hre from "hardhat";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const { ethers } = await hre.network.create({ network: "sepolia" });
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SEPOLIA_CHAIN_ID = 11155111n;
const CONFIRMATIONS = 2;                          // wait for 2 confirmations per transaction
const MIN_BALANCE = ethers.parseEther("0.05");    // stop if the deployer has less ETH
const THRESHOLD = 2;                              // signatures needed to mint

// Full record of the deployment (addresses, blocks, constructor args)
const DEPLOYMENTS_DIR = path.join(__dirname, "..", "deployments");
const RECORD_FILE = path.join(DEPLOYMENTS_DIR, "sepolia.json");

const ABI_DIR = path.join(DEPLOYMENTS_DIR, "abis");

// Simple address file for the relayer and other services
const ADDRESS_FILE = fs.existsSync("/app/outputs")
	? "/app/outputs/relayer/contract-address.json"
	: path.join(__dirname, "..", "..", "relayer", "src", "contracts", "contract-address.json");

const RELAYER_ABI_DIR = path.join(path.dirname(ADDRESS_FILE), "abis");

type Record = {
	chainId: number;
	deployer: string;
	addresses: { [contract: string]: string };
	blocks: { [contract: string]: number };
	constructorArgs: { [contract: string]: unknown[] };
	complete: boolean;
};

// Load what was saved by an earlier run, or start empty
function loadRecord(chainId: number): Record {
	if (fs.existsSync(RECORD_FILE)) {
		return JSON.parse(fs.readFileSync(RECORD_FILE, "utf8"));
	}
	return { chainId, deployer: "", addresses: {}, blocks: {}, constructorArgs: {}, complete: false };
}

// Write both files. Called after every step, so a crash never loses an address.
function save(record: Record) {
	fs.mkdirSync(path.dirname(RECORD_FILE), { recursive: true });
	fs.writeFileSync(RECORD_FILE, JSON.stringify(record, null, 2));

	fs.mkdirSync(path.dirname(ADDRESS_FILE), { recursive: true });
	fs.writeFileSync(
		ADDRESS_FILE,
		JSON.stringify({ ...record.addresses, chainId: record.chainId, blocks: record.blocks }, null, 2),
	);
}

async function writeAbis(record: Record) {
	const dirs = [ABI_DIR, RELAYER_ABI_DIR];
	dirs.forEach((dir) => fs.mkdirSync(dir, { recursive: true }));

	for (const name of Object.keys(record.addresses)) {
		const artifact = await hre.artifacts.readArtifact(name);
		const content = JSON.stringify(artifact, null, 2);
		for (const dir of dirs) {
			fs.writeFileSync(path.join(dir, `${name}.json`), content);
		}
	}

	console.log("Record      :", RECORD_FILE);
	console.log("ABIs        :", ABI_DIR);
	console.log("Address file:", ADDRESS_FILE);
}

async function assertDeployed(record: Record) {
	for (const [name, address] of Object.entries(record.addresses)) {
		const code = await ethers.provider.getCode(address);
		if (code === "0x") throw new Error(`No contract code for ${name} at ${address} on this network`);
	}
}

// Deploys one contract, or returns the saved address if it was already deployed.
async function deploy(record: Record, name: string, args: unknown[]): Promise<string> {
	if (record.addresses[name]) {
		console.log(`[SKIP] ${name} already deployed at ${record.addresses[name]}`);
		return record.addresses[name];
	}

	console.log(`Deploying ${name}...`);
	const factory = await ethers.getContractFactory(name);
	const contract = await factory.deploy(...args);
	const receipt = await contract.deploymentTransaction()?.wait(CONFIRMATIONS);
	const address = await contract.getAddress();

	record.addresses[name] = address;
	record.blocks[name] = receipt?.blockNumber ?? 0;
	record.constructorArgs[name] = args.map((a) => (typeof a === "bigint" ? a.toString() : a));
	save(record);

	console.log(`[SUCCESS] ${name}: ${address}`);
	return address;
}

async function main() {
	// Step 1: make sure we are on Sepolia
	const { chainId } = await ethers.provider.getNetwork();
	if (chainId !== SEPOLIA_CHAIN_ID) {
		throw new Error(`Wrong network: chain ${chainId}, expected Sepolia (${SEPOLIA_CHAIN_ID})`);
	}

	// Step 2: if everything was already deployed, only regenerate the address and ABI files.
	// No private keys or ETH are needed for this.
	const record = loadRecord(Number(chainId));
	if (record.complete) {
		console.log("[SKIP] Deployment already complete. Regenerating output files.");
		await assertDeployed(record);
		save(record);
		await writeAbis(record);
		console.table(record.addresses);
		return;
	}

	// Step 3: read and check the environment variables
	const relayerKey = process.env.PRIVATE_KEY_R;
	if (!relayerKey) throw new Error("PRIVATE_KEY_R is missing");

	const relayer = new ethers.Wallet(relayerKey).address;

	const privateKeys = [process.env.PRIVATE_KEY_1, process.env.PRIVATE_KEY_2, relayerKey].filter(
		(key): key is string => Boolean(key),
	);

	if (privateKeys.length < THRESHOLD) {
		throw new Error(`Need at least ${THRESHOLD} private keys (PRIVATE_KEY_1, PRIVATE_KEY_2, PRIVATE_KEY_R)`);
	}

	// The contract needs the attestors' ADDRESSES, not their private keys
	const attestors = privateKeys.map((key) => new ethers.Wallet(key).address);

	// Step 4: make sure the deployer can pay for gas
	const [deployer] = await ethers.getSigners();
	const balance = await ethers.provider.getBalance(deployer.address);
	if (balance < MIN_BALANCE) {
		throw new Error(`Deployer has ${ethers.formatEther(balance)} ETH, needs at least ${ethers.formatEther(MIN_BALANCE)}`);
	}
	if (!record.deployer) record.deployer = deployer.address;
	console.log("Deployer :", deployer.address);
	console.log("Balance  :", ethers.formatEther(balance), "ETH");
	console.log("Attestors:", attestors.join(", "));

	// Step 5: deploy the four contracts (already deployed ones are skipped)
	const energyToken = await deploy(record, "EnergyToken", [
		ethers.parseUnits("1", 18),       // initial supply
		ethers.parseUnits("20000", 18),   // max supply
	]);

	const paymentToken = await deploy(record, "PaymentToken", []);
	await deploy(record, "EnergySettlement", [relayer, paymentToken, energyToken]);
	const mintAttestor = await deploy(record, "EnergyMintAttestor", [energyToken, attestors, THRESHOLD]);

	// Step 6: give the attestor contract ownership of the token (cannot be undone)
	const token = await ethers.getContractAt("EnergyToken", energyToken);
	if ((await token.owner()).toLowerCase() !== mintAttestor.toLowerCase()) {
		console.log("Transferring token ownership to", mintAttestor);
		const tx = await token.transferOwnership(mintAttestor);
		await tx.wait(CONFIRMATIONS);
	}
	if ((await token.owner()).toLowerCase() !== mintAttestor.toLowerCase()) {
		throw new Error("Ownership transfer failed");
	}

	// Step 7: mark as complete, then write the record, address file and ABIs
	record.complete = true;
	save(record);
	await writeAbis(record);

	console.log("\n[SUCCESS] Deployment complete!");
	console.table(record.addresses);
}

main().catch((error) => {
	console.error("[ERROR] Deployment failed:", error);
	process.exitCode = 1;
});