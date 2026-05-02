// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.28;

contract EnergyTracker {
	// this message variable will store the current message on the blockchain.
	//  It is initialized in the constructor and can be updated using the setMessage function.
	// this message is stored on the blockchain, which means it is persistent and can be 
	// accessed by anyone who interacts with the contract. 
	// The getMessage function allows anyone to retrieve the current message stored in the contract.
	// store in the blockchain means that the data is immutable and transparent, 
	// allowing for trustless interactions. 
	// However, it also means that updating the message will require a transaction, 
	// which incurs gas costs.
	//  Therefore, it's important to consider the frequency of updates and the 
	// cost implications when using this contract in a real-world scenario.
    string private message;
	// uint256 public transferred;
    // uint256 public score;
    // uint256 public totalHouseholds;
    // uint256 public receivingNow;
    
    event EnergyStatus(uint256 generation, uint256 consumption, uint256 timestamp);
    
	event EnergyTransfer(uint256 amount, uint256 timestamp);

    constructor() {
        message = "Hello from Hardhat!";
		// transferred = 0;
        // score = 0;
        // totalHouseholds = 6;
        // receivingNow = 3;

    }
    
	// This contract allows anyone to set a new message, which will be stored on the blockchain.
	// It also emits an event whenever the message is updated.
	// The message can be retrieved using the getMessage function.
	// Note: In a production scenario, consider adding access control to restrict who can update the message.
	// This is a simple example for demonstration purposes.
	// Usage:
	// 1. Deploy the contract.
	// 2. Call reportEnergy with a new string to update the energy status.
	// 3. Call getMessage to retrieve the current energy status.
    function reportEnergy(uint256 generation, uint256 consumption, uint256 timestamp) public {
        emit EnergyStatus(generation, consumption, timestamp);
		
    }

	// function transferEnergy(uint256 amount, uint256 timestamp) public {
    // emit EnergyTransfer(amount, timestamp);

    // transferred += amount;
    // receivingNow += 1;
	// }
    
    function getMessage() public view returns (string memory) {
        return message;
    }
}
