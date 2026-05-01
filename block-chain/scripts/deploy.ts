
import { network } from "hardhat"
import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const { ethers } = await network.connect({
  network: "docker",
})

async function main() {
  console.log("🚀 Starting EnergyTrading deployment...")

  // ✅ Deploy EnergyTrading instead of MessageStorage
  const EnergyTrading = await ethers.getContractFactory("EnergyTrading")
  const energyTrading = await EnergyTrading.deploy()

  await energyTrading.waitForDeployment()

  const address = await energyTrading.getAddress()

  console.log("✅ EnergyTrading deployed to:", address)

  // 📁 Output folder (Docker or local)
  const contractsDir = fs.existsSync("/app/outputs")
    ? "/app/outputs"
    : path.join(__dirname, "..", "..", "mobile-app", "src", "contracts")

  if (!fs.existsSync(contractsDir)) {
    fs.mkdirSync(contractsDir, { recursive: true })
  }

  // 📝 Save contract address
  fs.writeFileSync(
    path.join(contractsDir, "contract-address.json"),
    JSON.stringify({ EnergyTrading: address }, null, 2)
  )

  console.log("📝 Contract address saved")

  // 📝 Save ABI
  const artifactPath = path.join(
    __dirname,
    "..",
    "artifacts",
    "contracts",
    "EnergyTrading.sol",
    "EnergyTrading.json"
  )

  const artifactData = JSON.parse(fs.readFileSync(artifactPath, "utf8"))

  fs.writeFileSync(
    path.join(contractsDir, "EnergyTrading.json"),
    JSON.stringify(artifactData, null, 2)
  )

  console.log("📝 Contract ABI saved")
  console.log("✅ Deployment complete!")
  console.log(`📍 Files available at: ${contractsDir}`)


  await energyTrading.registerHousehold(accounts[1].address, "house_1", 5)
await energyTrading.registerHousehold(accounts[2].address, "house_2", 3)

console.log("⚡ Adding initial energy data...")

await energyTrading.connect(accounts[1]).reportEnergyStatus(300, 120)
await energyTrading.connect(accounts[2]).reportEnergyStatus(150, 200)
}

main().catch((error) => {
  console.error("❌ Deployment failed:", error)
  process.exitCode = 1
})

const accounts = await ethers.getSigners()

console.log("🏠 Registering households...")

