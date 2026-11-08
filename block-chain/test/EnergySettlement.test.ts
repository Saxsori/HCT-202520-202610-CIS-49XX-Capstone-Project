import { expect } from "chai";
import { network } from "hardhat";

const { ethers } = await network.create();

type Transfer = { from: string; to: string; amount: bigint; price: bigint };

// Must match Solidity's keccak256(abi.encode(transfers)) for Transfer[]
function buildBatch(data: { from: string; to: string; amount: number; price?: number }[]) {
	const transfers: Transfer[] = data.map((d) => ({
		from: d.from,
		to: d.to,
		amount: BigInt(d.amount),
		price: BigInt(d.price ?? 1_000_000), // payment = amount * price / 1e6
	}));

	const abiCoder = ethers.AbiCoder.defaultAbiCoder();
	const encoded = abiCoder.encode(
		["tuple(address,address,uint256,uint256)[]"],
		[transfers.map((t) => [t.from, t.to, t.amount, t.price])]
	);
	const batchHash = ethers.keccak256(encoded);

	return { transfers, batchHash };
}

async function deploySettlement() {
	const [owner, relayer, seller, buyer, other] = await ethers.getSigners();

	const TokenFactory = await ethers.getContractFactory("EnergyToken");
	const energyToken = await TokenFactory.deploy(9, 1000000);
	await energyToken.waitForDeployment();
	const paymentToken = await TokenFactory.deploy(9, 1000000);
	await paymentToken.waitForDeployment();

	// constructor(relayer, paymentToken, energyToken): order matters
	const contract = await ethers.deployContract("EnergySettlement", [
		relayer.address,
		await paymentToken.getAddress(),
		await energyToken.getAddress(),
	]);
	await contract.waitForDeployment();
	const settlementAddr = await contract.getAddress();

	// Fund and approve so transfers actually settle (deployer owns both tokens)
	await energyToken.mint(seller.address, 100_000n);
	await paymentToken.mint(buyer.address, 100_000n);
	await energyToken.connect(seller).approve(settlementAddr, ethers.MaxUint256);
	await paymentToken.connect(buyer).approve(settlementAddr, ethers.MaxUint256);

	return { contract, energyToken, paymentToken, owner, relayer, seller, buyer, other };
}

describe("EnergySettlement", function () {
	it("starts with batchId = 0", async function () {
		const { contract } = await deploySettlement();
		expect(await contract.batchId()).to.equal(0n);
	});

	it("starts with currentBatchHash as zero bytes", async function () {
		const { contract } = await deploySettlement();
		expect(await contract.currentBatchHash()).to.equal(ethers.ZeroHash);
	});

	it("increments batchId after settlement", async function () {
		const { contract, relayer, seller, buyer } = await deploySettlement();
		const { transfers, batchHash } = buildBatch([
			{ from: seller.address, to: buyer.address, amount: 10 },
		]);

		await contract.connect(relayer).settleBatch(transfers, batchHash);
		expect(await contract.batchId()).to.equal(1n);
	});

	it("stores the batchHash on-chain after settlement", async function () {
		const { contract, relayer, seller, buyer } = await deploySettlement();
		const { transfers, batchHash } = buildBatch([
			{ from: seller.address, to: buyer.address, amount: 5 },
		]);

		await contract.connect(relayer).settleBatch(transfers, batchHash);
		expect(await contract.currentBatchHash()).to.equal(batchHash);
	});

	it("emits BatchSettled with correct batchId and hash", async function () {
		const { contract, relayer, seller, buyer } = await deploySettlement();
		const { transfers, batchHash } = buildBatch([
			{ from: seller.address, to: buyer.address, amount: 5 },
		]);

		await contract.connect(relayer).settleBatch(transfers, batchHash);

		// BatchSettled(batchId, batchHash, timestamp): the timestamp is not deterministic
		const events = await contract.queryFilter(contract.filters.BatchSettled(), 0, "latest");
		expect(events).to.have.length(1);
		expect(events[0].args.batchId).to.equal(1n);
		expect(events[0].args.batchHash).to.equal(batchHash);
	});

	it("emits EnergyTransferred for each transfer in the batch", async function () {
		const { contract, relayer, seller, buyer } = await deploySettlement();
		const deploymentBlock = await ethers.provider.getBlockNumber();

		const { transfers, batchHash } = buildBatch([
			{ from: seller.address, to: buyer.address, amount: 5 },
			{ from: seller.address, to: buyer.address, amount: 3 },
		]);

		await contract.connect(relayer).settleBatch(transfers, batchHash);

		const events = await contract.queryFilter(
			contract.filters.EnergyTransferred(),
			deploymentBlock,
			"latest"
		);

		expect(events).to.have.length(2);
		expect(events[0].args.from).to.equal(seller.address);
		expect(events[0].args.to).to.equal(buyer.address);
		expect(events[0].args.amount).to.equal(5n);
		expect(events[1].args.amount).to.equal(3n);
		expect(events[0].args.batchId).to.equal(1n);
	});

	it("moves energy and payment tokens when a transfer settles", async function () {
		const { contract, energyToken, paymentToken, relayer, seller, buyer } = await deploySettlement();
		const buyerEnergyBefore = await energyToken.balanceOf(buyer.address);
		const sellerPaymentBefore = await paymentToken.balanceOf(seller.address);

		// price 2_000_000 => payment = 10 * 2_000_000 / 1e6 = 20
		const { transfers, batchHash } = buildBatch([
			{ from: seller.address, to: buyer.address, amount: 10, price: 2_000_000 },
		]);
		await contract.connect(relayer).settleBatch(transfers, batchHash);

		expect(await energyToken.balanceOf(buyer.address)).to.equal(buyerEnergyBefore + 10n);
		expect(await paymentToken.balanceOf(seller.address)).to.equal(sellerPaymentBefore + 20n);
	});

	it("emits MatchFailed and skips the transfer when the seller lacks balance", async function () {
		const { contract, relayer, seller, buyer } = await deploySettlement();
		const { transfers, batchHash } = buildBatch([
			{ from: seller.address, to: buyer.address, amount: 999_999_999 },
		]);

		await expect(contract.connect(relayer).settleBatch(transfers, batchHash))
			.to.emit(contract, "MatchFailed")
			.withArgs(seller.address, buyer.address, "insufficient balance or allowance");
	});

	it("batchId increments correctly across multiple batches", async function () {
		const { contract, relayer, seller, buyer } = await deploySettlement();

		const batch1 = buildBatch([{ from: seller.address, to: buyer.address, amount: 1 }]);
		const batch2 = buildBatch([{ from: seller.address, to: buyer.address, amount: 2 }]);

		await contract.connect(relayer).settleBatch(batch1.transfers, batch1.batchHash);
		await contract.connect(relayer).settleBatch(batch2.transfers, batch2.batchHash);

		expect(await contract.batchId()).to.equal(2n);
	});

	it("reverts if caller is not the relayer", async function () {
		const { contract, other, seller, buyer } = await deploySettlement();
		const { transfers, batchHash } = buildBatch([
			{ from: seller.address, to: buyer.address, amount: 5 },
		]);

		await expect(
			contract.connect(other).settleBatch(transfers, batchHash)
		).to.be.revertedWith("only relayer can settle");
	});

	it("reverts if batchHash is zero", async function () {
		const { contract, relayer, seller, buyer } = await deploySettlement();
		const { transfers } = buildBatch([
			{ from: seller.address, to: buyer.address, amount: 5 },
		]);

		await expect(
			contract.connect(relayer).settleBatch(transfers, ethers.ZeroHash)
		).to.be.revertedWith("Invalid hash");
	});

	it("reverts if batchHash does not match transfers", async function () {
		const { contract, relayer, seller, buyer } = await deploySettlement();
		const { transfers } = buildBatch([
			{ from: seller.address, to: buyer.address, amount: 5 },
		]);

		const wrongHash = ethers.keccak256(ethers.toUtf8Bytes("wrong"));

		await expect(
			contract.connect(relayer).settleBatch(transfers, wrongHash)
		).to.be.revertedWith("Hash mismatch");
	});

	it("reverts if transfer data is tampered after hash was computed", async function () {
		const { contract, relayer, seller, buyer } = await deploySettlement();
		const { transfers, batchHash } = buildBatch([
			{ from: seller.address, to: buyer.address, amount: 5 },
		]);

		const tampered = [{ ...transfers[0], amount: 999n }];

		await expect(
			contract.connect(relayer).settleBatch(tampered, batchHash)
		).to.be.revertedWith("Hash mismatch");
	});
});