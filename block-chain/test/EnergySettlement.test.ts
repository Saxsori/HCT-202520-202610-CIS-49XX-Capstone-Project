// test/EnergySettlement.test.ts
import { expect } from "chai";
import { network } from "hardhat";
const { ethers } = await network.connect();

// Helper: build transfers + compute the correct batchHash
function buildBatch(data: { from: string; to: string; amount: number }[]) {
  const transfers = data.map(d => ({
    from: d.from,
    to: d.to,
    amount: BigInt(d.amount),
  }));

  const abiCoder = ethers.AbiCoder.defaultAbiCoder();
  const encoded = abiCoder.encode(
    ["tuple(string,string,uint256)[]"],
    [transfers.map(t => [t.from, t.to, t.amount])]
  );
  const batchHash = ethers.keccak256(encoded);

  return { transfers, batchHash };
}

describe("EnergySettlement", function () {

  // ───────────────────────────────────────────────
  // Deployment
  // ───────────────────────────────────────────────
  it("starts with batchId = 0", async function () {
    const contract = await ethers.deployContract("EnergySettlement");
    expect(await contract.batchId()).to.equal(0n);
  });

  it("starts with currentBatchHash as zero bytes", async function () {
    const contract = await ethers.deployContract("EnergySettlement");
    expect(await contract.currentBatchHash()).to.equal(ethers.ZeroHash);
  });

  // ───────────────────────────────────────────────
  // settleBatch — happy path
  // ───────────────────────────────────────────────
  it("increments batchId after settlement", async function () {
    const contract = await ethers.deployContract("EnergySettlement");
    const { transfers, batchHash } = buildBatch([
      { from: "prosumer_1", to: "consumer_1", amount: 10 },
    ]);

    await contract.settleBatch(transfers, batchHash);
    expect(await contract.batchId()).to.equal(1n);
  });

  it("stores the batchHash on-chain after settlement", async function () {
    const contract = await ethers.deployContract("EnergySettlement");
    const { transfers, batchHash } = buildBatch([
      { from: "prosumer_1", to: "consumer_1", amount: 5 },
    ]);

    await contract.settleBatch(transfers, batchHash);
    expect(await contract.currentBatchHash()).to.equal(batchHash);
  });

  it("emits BatchSettled with correct batchId and hash", async function () {
    const contract = await ethers.deployContract("EnergySettlement");
    const { transfers, batchHash } = buildBatch([
      { from: "prosumer_1", to: "consumer_1", amount: 5 },
    ]);

    await expect(contract.settleBatch(transfers, batchHash))
      .to.emit(contract, "BatchSettled")
      .withArgs(1n, batchHash);
  });

  it("emits EnergyTransferred for each transfer in the batch", async function () {
    const contract = await ethers.deployContract("EnergySettlement");
    const deploymentBlock = await ethers.provider.getBlockNumber();

    const { transfers, batchHash } = buildBatch([
      { from: "prosumer_1", to: "consumer_1", amount: 5 },
      { from: "prosumer_2", to: "consumer_2", amount: 3 },
    ]);

    await contract.settleBatch(transfers, batchHash);

    const events = await contract.queryFilter(
      contract.filters.EnergyTransferred(),
      deploymentBlock,
      "latest"
    );

    expect(events).to.have.length(2);
    expect(events[0].args.from).to.equal("prosumer_1");
    expect(events[1].args.from).to.equal("prosumer_2");
  });

  it("batchId increments correctly across multiple batches", async function () {
    const contract = await ethers.deployContract("EnergySettlement");

    const batch1 = buildBatch([{ from: "A", to: "B", amount: 1 }]);
    const batch2 = buildBatch([{ from: "C", to: "D", amount: 2 }]);

    await contract.settleBatch(batch1.transfers, batch1.batchHash);
    await contract.settleBatch(batch2.transfers, batch2.batchHash);

    expect(await contract.batchId()).to.equal(2n);
  });

  // ───────────────────────────────────────────────
  // settleBatch — reverts
  // ───────────────────────────────────────────────
  it("reverts if batchHash is zero", async function () {
    const contract = await ethers.deployContract("EnergySettlement");
    const { transfers } = buildBatch([
      { from: "prosumer_1", to: "consumer_1", amount: 5 },
    ]);

    await expect(
      contract.settleBatch(transfers, ethers.ZeroHash)
    ).to.be.revertedWith("Invalid hash");
  });

  it("reverts if batchHash does not match transfers", async function () {
    const contract = await ethers.deployContract("EnergySettlement");
    const { transfers } = buildBatch([
      { from: "prosumer_1", to: "consumer_1", amount: 5 },
    ]);

    const wrongHash = ethers.keccak256(ethers.toUtf8Bytes("wrong"));

    await expect(
      contract.settleBatch(transfers, wrongHash)
    ).to.be.revertedWith("Hash mismatch");
  });

  it("reverts if transfer data is tampered after hash was computed", async function () {
    const contract = await ethers.deployContract("EnergySettlement");
    const { transfers, batchHash } = buildBatch([
      { from: "prosumer_1", to: "consumer_1", amount: 5 },
    ]);

    const tampered = [{ ...transfers[0], amount: BigInt(999) }];

    await expect(
      contract.settleBatch(tampered, batchHash)
    ).to.be.revertedWith("Hash mismatch");
  });

});
