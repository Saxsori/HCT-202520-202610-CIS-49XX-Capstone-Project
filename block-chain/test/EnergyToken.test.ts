import { expect } from "chai";
import { network } from "hardhat";

const { ethers } = await network.create();

describe("EnergyToken: Token Details", function () {
	it("sets the correct name, symbol and decimals", async function () {
		try {
			const Factory = await ethers.getContractFactory("EnergyToken");
			const token = await Factory.deploy(9, 1000000);
			await token.waitForDeployment();

			expect(await token.name()).to.equal("EnergyToken");
			expect(await token.symbol()).to.equal("ETK");
			expect(await token.decimals()).to.equal(18);
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
});

describe("EnergyToken: Initial Supply", function () {
	it("assigns the initial supply to the deployer", async function () {
		try {
			const [deployer] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyToken");
			const token = await Factory.deploy(9, 1000000);
			await token.waitForDeployment();

			expect(await token.balanceOf(deployer.address)).to.equal(9);
			expect(await token.totalSupply()).to.equal(9);
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
});

describe("EnergyToken: Minting", function () {
	it("allows the owner to mint tokens up to the cap", async function () {
		try {
			const [deployer] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyToken");
			const token = await Factory.deploy(9, 1000000);
			await token.waitForDeployment();

			await token.mint(deployer.address, 999991);
			expect(await token.totalSupply()).to.equal(1000000);
			expect(await token.balanceOf(deployer.address)).to.equal(1000000);

			await expect(token.mint(deployer.address, 1)).to.be.revertedWith("EnergyToken: cap exceeded");
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});

	it("owner tries to mint past the cap", async function () {
		try {
			const [deployer] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyToken");
			const token = await Factory.deploy(9, 1000000);
			await token.waitForDeployment();

			await expect(token.mint(deployer.address, 1000000)).to.be.revertedWith("EnergyToken: cap exceeded");
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});

	it("allows owner to mint to another address", async function () {
		try {
			const [deployer, other] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyToken");
			const token = await Factory.deploy(9, 1000000);
			await token.waitForDeployment();

			await token.mint(other.address, 999991);
			expect(await token.totalSupply()).to.equal(1000000);
			expect(await token.balanceOf(other.address)).to.equal(999991);
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});

	// A non-owner cannot mint
	it("A non-owner cannot mint", async function () {
		try {
			const [deployer, other] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyToken");
			const token = await Factory.deploy(9, 1000000);
			await token.waitForDeployment();

			await expect(
				token.connect(other).mint(other.address, 999991)
			).to.be.revertedWithCustomError(token, "OwnableUnauthorizedAccount").withArgs(other.address);
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
});

describe("EnergyToken: Transfers", function () {
	it("allows normal transfers", async function () {
		try {
			const [deployer, other] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyToken");
			const token = await Factory.deploy(9, 1000000);
			await token.waitForDeployment();

			await token.transfer(other.address, 4);
			expect(await token.balanceOf(deployer.address)).to.equal(5);
			expect(await token.balanceOf(other.address)).to.equal(4);
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
});

describe("EnergyToken: Transfers with Insufficient Balance", function () {
	it("reverts transfers when sender has insufficient balance", async function () {
		try {
			const [deployer, other] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyToken");
			const token = await Factory.deploy(9, 1000000);
			await token.waitForDeployment();

			// Attempt to transfer more than the deployer's balance
			// The deployer has 9 tokens, other has 0 tokens, trying to transfer 1 token from other to deployer should fail
			// The error message should indicate that the sender has insufficient balance, with args showing the sender's address, current balance, and attempted transfer amount
			await expect(token.connect(other).transfer(deployer.address, 1)).to.be.revertedWithCustomError(token, "ERC20InsufficientBalance").withArgs(other.address, 0, 1);

		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
});

describe("EnergyToken: Burning", function () {
	it("allows owner to burn tokens", async function () {
		try {
			const [deployer] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyToken");
			const token = await Factory.deploy(9, 1000000);
			await token.waitForDeployment();

			await token.burn(2);
			expect(await token.balanceOf(deployer.address)).to.equal(7);
			expect(await token.totalSupply()).to.equal(7);
		
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});

	it("reverts burning more than balance", async function () {
		try {
			const [deployer] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyToken");
			const token = await Factory.deploy(9, 1000000);
			await token.waitForDeployment();

			await expect(token.burn(10)).to.be.revertedWithCustomError(token, "ERC20InsufficientBalance").withArgs(deployer.address, 9, 10);
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});

	it("reverts burning when non-owner tries to burn", async function () {
		try {
			const [deployer, other] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyToken");
			const token = await Factory.deploy(9, 1000000);
			await token.waitForDeployment();
			
			// The error message should indicate that the non-owner has insufficient allowance to burn tokens from the deployer's account, with args showing the non-owner's address, current allowance (0), and attempted burn amount (1)
			// The non-owner (other) is trying to burn 1 token from the deployer's account, but has no allowance set, so it should revert with an insufficient allowance error
			await expect(token.connect(other).burnFrom(deployer.address, 1)).to.be.revertedWithCustomError(token, "ERC20InsufficientAllowance").withArgs(other.address, 0, 1);
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});

	// Burning for non-owner with allowance
	it("allows non-owner to burn tokens with allowance", async function () {
		try {
			const [deployer, other] = await ethers.getSigners();
			const Factory = await ethers.getContractFactory("EnergyToken");
			const token = await Factory.deploy(9, 1000000);
			await token.waitForDeployment();

			// Deployer approves other to burn 3 tokens from deployer's account
			await token.approve(other.address, 3);

			// Other burns 2 tokens from deployer's account
			await token.connect(other).burnFrom(deployer.address, 2);

			expect(await token.balanceOf(deployer.address)).to.equal(7);
			expect(await token.totalSupply()).to.equal(7);
		} catch (error) {
			console.error("Error during test execution:", error);
			throw error;
		}
	});
});