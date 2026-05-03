import { ethers } from "ethers";
import hre from "hardhat";

async function main() {
  console.log("⚡ Updating blockchain energy data...");

  const provider = new ethers.JsonRpcProvider("http://127.0.0.1:8545");
  const signer = await provider.getSigner();

  const artifact = await hre.artifacts.readArtifact("EnergyTrading");

  const contract = new ethers.Contract(
    "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9",
    artifact.abi,
    signer
  );

  const generation = 1500;
  const consumption = 900;

  const tx = await contract.reportEnergyStatus(generation, consumption);
  await tx.wait();

  console.log("✅ Blockchain updated");
  console.log("TX:", tx.hash);
}

main().catch(console.error);