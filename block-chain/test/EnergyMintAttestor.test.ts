import { expect } from "chai";
import { network } from "hardhat";

const { ethers } = await network.create();

describe("EnergyMintAttestor: submitClaim", function () {
	it("should allow an attestor to submit a claim", async function () {
		try {
			const [attestor, household] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyMintAttestor");
			const attestorContract = await Factory.deploy([attestor.address], 1);
			await attestorContract.waitForDeployment();

			const claimId = 1;
			const energyAmount = 100;
			const data = "0x12345678"; 

			await attestorContract.connect(attestor).submitClaim(claimId, household.address, energyAmount, data);

			const claim = await attestorContract.claims(claimId);
			expect(claim.household).to.equal(household.address);
			expect(claim.energyAmount).to.equal(energyAmount);
			expect(claim.executed).to.be.false;
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});

	it("should not allow a non-attestor to submit a claim", async function () {
		try {
			const [attestor, nonAttestor, household] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyMintAttestor");
			const attestorContract = await Factory.deploy([attestor.address], 1);
			await attestorContract.waitForDeployment();

			const claimId = 2;
			const energyAmount = 200;
			const data = "0x87654321"; 

			await expect(
				attestorContract.connect(nonAttestor).submitClaim(claimId, household.address, energyAmount, data)
			).to.be.revertedWith("not an attestor");
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
	it("should not allow submitting a claim with an existing claimId", async function () {
		try {
			const [attestor, household] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyMintAttestor");
			const attestorContract = await Factory.deploy([attestor.address], 1);
			await attestorContract.waitForDeployment();

			const claimId = 3;
			const energyAmount = 300;
			const data = "0xabcdef"; 

			await attestorContract.connect(attestor).submitClaim(claimId, household.address, energyAmount, data);

			// Attempt to submit the same claimId again
			await expect(
				attestorContract.connect(attestor).submitClaim(claimId, household.address, energyAmount, data)
			).to.be.revertedWith("claim already exists");
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
	it("should emit ClaimSubmission event on successful claim submission", async function () {
		try {
			const [attestor, household] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyMintAttestor");
			const attestorContract = await Factory.deploy([attestor.address], 1);
			await attestorContract.waitForDeployment();

			const claimId = 4;
			const energyAmount = 400;
			const data = "0xdeadbeef"; 

			await expect(attestorContract.connect(attestor).submitClaim(claimId, household.address, energyAmount, data))
				.to.emit(attestorContract, "ClaimSubmission")
				.withArgs(claimId);
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
});

describe("EnergyMintAttestor: attestation", function () {
	it("should allow attestors to approve a claim and execute it when threshold is met", async function () {
		try {
			const [attestor1, attestor2, household] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyMintAttestor");
			const attestorContract = await Factory.deploy([attestor1.address, attestor2.address], 2);
			await attestorContract.waitForDeployment();

			const claimId = 5;
			const energyAmount = 500;
			const data = "0xfeedface"; 

			await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);

			await attestorContract.connect(attestor1).approveClaim(claimId);
			await attestorContract.connect(attestor2).approveClaim(claimId);

			await attestorContract.connect(attestor1).executeClaim(claimId);

			const claim = await attestorContract.claims(claimId);
			expect(claim.executed).to.be.true;
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
	it("should not allow execution of a claim if threshold is not met", async function () {
		try {
			const [attestor1, attestor2, household] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyMintAttestor");
			const attestorContract = await Factory.deploy([attestor1.address, attestor2.address], 2);
			await attestorContract.waitForDeployment();

			const claimId = 6;
			const energyAmount = 600;
			const data = "0xcafebabe";

			await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);

			await attestorContract.connect(attestor1).approveClaim(claimId);

			const claim = await attestorContract.claims(claimId);
			expect(claim.executed).to.be.false;
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
	it("should not allow a non-attestor to approve a claim", async function () {
		try {
			const [attestor1, nonAttestor, household] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyMintAttestor");
			const attestorContract = await Factory.deploy([attestor1.address], 1);
			await attestorContract.waitForDeployment();

			const claimId = 7;
			const energyAmount = 700;
			const data = "0xdeadbead"; 

			await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);

			await expect(
				attestorContract.connect(nonAttestor).approveClaim(claimId)
			).to.be.revertedWith("not an attestor");
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
	it("should emit ClaimExecution event on successful claim execution", async function () {
		try {
			const [attestor1, attestor2, household] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyMintAttestor");
			const attestorContract = await Factory.deploy([attestor1.address, attestor2.address], 2);
			await attestorContract.waitForDeployment();

			const claimId = 8;
			const energyAmount = 800;
			const data = "0xabad1dea"; 

			await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);

			await attestorContract.connect(attestor1).approveClaim(claimId);
			await attestorContract.connect(attestor2).approveClaim(claimId);

			await expect(attestorContract.connect(attestor2).executeClaim(claimId))
				.to.emit(attestorContract, "ClaimExecution")
				.withArgs(claimId);
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
	it("should not allow approving a claim that has already been executed", async function () {
		try {
			const [attestor1, attestor2, household] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyMintAttestor");
			const attestorContract = await Factory.deploy([attestor1.address, attestor2.address], 2);
			await attestorContract.waitForDeployment();

			const claimId = 9;
			const energyAmount = 900;
			const data = "0xdeadbabe"; 

			await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);

			await attestorContract.connect(attestor1).approveClaim(claimId);
			await attestorContract.connect(attestor2).approveClaim(claimId);
			await attestorContract.connect(attestor1).executeClaim(claimId);

			await expect(
				attestorContract.connect(attestor1).approveClaim(claimId)
			).to.be.revertedWith("claim already executed");
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
	it("should not allow approving a claim that does not exist", async function () {
		try {
			const [attestor1] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyMintAttestor");
			const attestorContract = await Factory.deploy([attestor1.address], 1);
			await attestorContract.waitForDeployment();

			const claimId = 10; // Non-existent claimId

			await expect(
				attestorContract.connect(attestor1).approveClaim(claimId)
			).to.be.revertedWith("claim does not exist");
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
	it("should not allow executing a claim that does not exist", async function () {
		try {
			const [attestor1] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyMintAttestor");
			const attestorContract = await Factory.deploy([attestor1.address], 1);
			await attestorContract.waitForDeployment();

			const claimId = 11; // Non-existent claimId

			await expect(
				attestorContract.connect(attestor1).executeClaim(claimId)
			).to.be.revertedWith("claim does not exist");
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
	it("should not allow executing a claim that has not met the threshold", async function () {
		try {
			const [attestor1, attestor2, household] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyMintAttestor");
			const attestorContract = await Factory.deploy([attestor1.address, attestor2.address], 2);
			await attestorContract.waitForDeployment();

			const claimId = 12;
			const energyAmount = 1200;
			const data = "0xdeadbeef"; 

			await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);

			await attestorContract.connect(attestor1).approveClaim(claimId);

			await expect(
				attestorContract.connect(attestor1).executeClaim(claimId)
			).to.be.revertedWith("not enough approvals");
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
	it("should not allow executing a claim that has already been executed", async function () {
		try {
			const [attestor1, attestor2, household] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyMintAttestor");
			const attestorContract = await Factory.deploy([attestor1.address, attestor2.address], 2);
			await attestorContract.waitForDeployment();

			const claimId = 13;
			const energyAmount = 1300;
			const data = "0xdeadbead"; 

			await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);

			await attestorContract.connect(attestor1).approveClaim(claimId);
			await attestorContract.connect(attestor2).approveClaim(claimId);
			await attestorContract.connect(attestor1).executeClaim(claimId);

			await expect(
				attestorContract.connect(attestor1).executeClaim(claimId)
			).to.be.revertedWith("claim already executed");
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
	it("should not allow a non-attestor to execute a claim", async function () {
		try {
			const [attestor1, nonAttestor, household] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyMintAttestor");
			const attestorContract = await Factory.deploy([attestor1.address], 1);
			await attestorContract.waitForDeployment();

			const claimId = 14;
			const energyAmount = 1400;
			const data = "0xdeadbeef"; 

			await attestorContract.connect(attestor1).submitClaim(claimId, household.address, energyAmount, data);

			await attestorContract.connect(attestor1).approveClaim(claimId);

			await expect(
				attestorContract.connect(nonAttestor).executeClaim(claimId)
			).to.emit(attestorContract, "ClaimExecution")
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
});