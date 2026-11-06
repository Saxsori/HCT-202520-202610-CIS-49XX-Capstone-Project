import { expect } from "chai";
import { network } from "hardhat";

const { ethers } = await network.create();

async function deployAttestor(attestors: string[], threshold: number) {
	// Fresh token per test: ownership can only be transferred once
	const TokenFactory = await ethers.getContractFactory("EnergyToken");
	const token = await TokenFactory.deploy(9, 1000000);
	await token.waitForDeployment();
	const tokenAddress = await token.getAddress();

	const Factory = await ethers.getContractFactory("EnergyMintAttestor");
	const attestorContract = await Factory.deploy(tokenAddress, attestors, threshold);
	await attestorContract.waitForDeployment();

	// executeClaim calls token.mint with msg.sender = the attestor contract,
	// so the attestor contract must own the token (Ownable).
	await token.transferOwnership(await attestorContract.getAddress());

	const mintData = (to: string, amount: number) =>
		token.interface.encodeFunctionData("mint", [to, amount]);

	return { token, attestorContract, mintData };
}

describe("EnergyMintAttestor: submitClaim", function () {
	it("should allow an attestor to submit a claim", async function () {
		const [attestor, household] = await ethers.getSigners();
		const { attestorContract, mintData } = await deployAttestor([attestor.address], 1);

		const claimId = 1;
		const energyAmount = 100;
		const data = mintData(household.address, energyAmount);

		await attestorContract.connect(attestor).submitClaim(claimId, household.address, energyAmount, data);

		const claim = await attestorContract.claims(claimId);
		expect(claim.household).to.equal(household.address);
		expect(claim.energyAmount).to.equal(energyAmount);
		expect(claim.executed).to.be.false;
	});

	it("should not allow a non-attestor to submit a claim", async function () {
		const [attestor, nonAttestor, household] = await ethers.getSigners();
		const { attestorContract, mintData } = await deployAttestor([attestor.address], 1);

		const claimId = 2;
		const energyAmount = 200;
		const data = mintData(household.address, energyAmount);

		await expect(
			attestorContract.connect(nonAttestor).submitClaim(claimId, household.address, energyAmount, data)
		).to.be.revertedWith("not an attestor");
	});

	it("should not allow submitting a claim with an existing claimId", async function () {
		const [attestor, household] = await ethers.getSigners();
		const { attestorContract, mintData } = await deployAttestor([attestor.address], 1);

		const claimId = 3;
		const energyAmount = 300;
		const data = mintData(household.address, energyAmount);

		await attestorContract.connect(attestor).submitClaim(claimId, household.address, energyAmount, data);

		await expect(
			attestorContract.connect(attestor).submitClaim(claimId, household.address, energyAmount, data)
		).to.be.revertedWith("claim already exists");
	});

	it("should emit ClaimSubmission event on successful claim submission", async function () {
		const [attestor, household] = await ethers.getSigners();
		const { attestorContract, mintData } = await deployAttestor([attestor.address], 1);

		const claimId = 4;
		const energyAmount = 400;
		const data = mintData(household.address, energyAmount);

		await expect(attestorContract.connect(attestor).submitClaim(claimId, household.address, energyAmount, data))
			.to.emit(attestorContract, "ClaimSubmission")
			.withArgs(claimId);
	});
});

describe("EnergyMintAttestor: attestation", function () {
	it("should allow attestors to approve a claim and execute it when threshold is met", async function () {
		const [attestor1, attestor2, household] = await ethers.getSigners();
		const { token, attestorContract, mintData } = await deployAttestor([attestor1.address, attestor2.address], 2);

		const claimId = 5;
		const energyAmount = 500;
		const data = mintData(household.address, energyAmount);
		const before = await token.balanceOf(household.address);

		await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);
		await attestorContract.connect(attestor1).approveClaim(claimId);
		await attestorContract.connect(attestor2).approveClaim(claimId);
		await attestorContract.connect(attestor1).executeClaim(claimId);

		const claim = await attestorContract.claims(claimId);
		expect(claim.executed).to.be.true;
		expect(await token.balanceOf(household.address)).to.equal(before + BigInt(energyAmount));
	});

	it("should not allow execution of a claim if threshold is not met", async function () {
		const [attestor1, attestor2, household] = await ethers.getSigners();
		const { attestorContract, mintData } = await deployAttestor([attestor1.address, attestor2.address], 2);

		const claimId = 6;
		const energyAmount = 600;
		const data = mintData(household.address, energyAmount);

		await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);
		await attestorContract.connect(attestor1).approveClaim(claimId);

		const claim = await attestorContract.claims(claimId);
		expect(claim.executed).to.be.false;
	});

	it("should not allow a non-attestor to approve a claim", async function () {
		const [attestor1, nonAttestor, household] = await ethers.getSigners();
		const { attestorContract, mintData } = await deployAttestor([attestor1.address], 1);

		const claimId = 7;
		const energyAmount = 700;
		const data = mintData(household.address, energyAmount);

		await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);

		await expect(
			attestorContract.connect(nonAttestor).approveClaim(claimId)
		).to.be.revertedWith("not an attestor");
	});

	it("should emit ClaimExecution event on successful claim execution", async function () {
		const [attestor1, attestor2, household] = await ethers.getSigners();
		const { attestorContract, mintData } = await deployAttestor([attestor1.address, attestor2.address], 2);

		const claimId = 8;
		const energyAmount = 800;
		const data = mintData(household.address, energyAmount);

		await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);
		await attestorContract.connect(attestor1).approveClaim(claimId);
		await attestorContract.connect(attestor2).approveClaim(claimId);

		await expect(attestorContract.connect(attestor2).executeClaim(claimId))
			.to.emit(attestorContract, "ClaimExecution")
			.withArgs(claimId, household.address, energyAmount);
	});

	it("should not allow approving a claim that has already been executed", async function () {
		const [attestor1, attestor2, household] = await ethers.getSigners();
		const { attestorContract, mintData } = await deployAttestor([attestor1.address, attestor2.address], 2);

		const claimId = 9;
		const energyAmount = 900;
		const data = mintData(household.address, energyAmount);

		await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);
		await attestorContract.connect(attestor1).approveClaim(claimId);
		await attestorContract.connect(attestor2).approveClaim(claimId);
		await attestorContract.connect(attestor1).executeClaim(claimId);

		await expect(
			attestorContract.connect(attestor1).approveClaim(claimId)
		).to.be.revertedWith("claim already executed");
	});

	it("should not allow approving a claim that does not exist", async function () {
		const [attestor1] = await ethers.getSigners();
		const { attestorContract } = await deployAttestor([attestor1.address], 1);

		await expect(
			attestorContract.connect(attestor1).approveClaim(10)
		).to.be.revertedWith("claim does not exist");
	});

	it("should not allow executing a claim that does not exist", async function () {
		const [attestor1] = await ethers.getSigners();
		const { attestorContract } = await deployAttestor([attestor1.address], 1);

		await expect(
			attestorContract.connect(attestor1).executeClaim(11)
		).to.be.revertedWith("claim does not exist");
	});

	it("should not allow executing a claim that has not met the threshold", async function () {
		const [attestor1, attestor2, household] = await ethers.getSigners();
		const { attestorContract, mintData } = await deployAttestor([attestor1.address, attestor2.address], 2);

		const claimId = 12;
		const energyAmount = 1200;
		const data = mintData(household.address, energyAmount);

		await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);
		await attestorContract.connect(attestor1).approveClaim(claimId);

		await expect(
			attestorContract.connect(attestor1).executeClaim(claimId)
		).to.be.revertedWith("not enough approvals");
	});

	it("should not allow executing a claim that has already been executed", async function () {
		const [attestor1, attestor2, household] = await ethers.getSigners();
		const { attestorContract, mintData } = await deployAttestor([attestor1.address, attestor2.address], 2);

		const claimId = 13;
		const energyAmount = 1300;
		const data = mintData(household.address, energyAmount);

		await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);
		await attestorContract.connect(attestor1).approveClaim(claimId);
		await attestorContract.connect(attestor2).approveClaim(claimId);
		await attestorContract.connect(attestor1).executeClaim(claimId);

		await expect(
			attestorContract.connect(attestor1).executeClaim(claimId)
		).to.be.revertedWith("claim already executed");
	});

	// executeClaim has no onlyAttestor modifier, so anyone can execute an approved claim.
	// If you add onlyAttestor to the contract, change this to expect revertedWith("not an attestor").
	it("should allow a non-attestor to execute a claim once the threshold is met", async function () {
		const [attestor1, nonAttestor, household] = await ethers.getSigners();
		const { token, attestorContract, mintData } = await deployAttestor([attestor1.address], 1);

		const claimId = 14;
		const energyAmount = 1400;
		const data = mintData(household.address, energyAmount);
		const before = await token.balanceOf(household.address);

		await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);
		await attestorContract.connect(attestor1).approveClaim(claimId);

		await expect(attestorContract.connect(nonAttestor).executeClaim(claimId))
			.to.emit(attestorContract, "ClaimExecution")
			.withArgs(claimId, household.address, energyAmount);
		expect(await token.balanceOf(household.address)).to.equal(before + BigInt(energyAmount));
	});

	it("should revert execution if the token call fails", async function () {
		const [attestor1, household] = await ethers.getSigners();
		const { attestorContract } = await deployAttestor([attestor1.address], 1);

		const claimId = 15;
		await attestorContract.connect(attestor1).submitClaim(claimId, household.address, 1, "0xfeedface");
		await attestorContract.connect(attestor1).approveClaim(claimId);

		await expect(
			attestorContract.connect(attestor1).executeClaim(claimId)
		).to.be.revertedWith("claim execution failed");
	});
});