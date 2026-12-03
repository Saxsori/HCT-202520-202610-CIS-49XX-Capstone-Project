import hre from "hardhat";
import deployment from "../deployments/contract-address.json"

const { ethers } = await hre.network.create({ network: "sepolia" });
const NEW_OWNER = "0xecBC78bDb203D1F168Ffc2701249f78664Fa7e19"

const token = await ethers.getContractAt("PaymentToken", deployment.PaymentToken);
const [signer] = await ethers.getSigners();
console.log("current owner:", await token.owner(), "signer:", signer.address);

const tx = await token.transferOwnership(NEW_OWNER);
await tx.wait(2);
console.log("new owner:", await token.owner());