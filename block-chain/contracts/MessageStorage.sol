// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.28;

contract MessageStorage {
    string private message;
    
    event MessageUpdated(string newMessage);
    
    constructor() {
        message = "Hello from Hardhat!";
    }
    
	// This contract allows anyone to set a new message, which will be stored on the blockchain.
	// It also emits an event whenever the message is updated.
	// The message can be retrieved using the getMessage function.
	// Note: In a production scenario, consider adding access control to restrict who can update the message.
	// This is a simple example for demonstration purposes.
	// Usage:
	// 1. Deploy the contract.
	// 2. Call setMessage with a new string to update the message.
	// 3. Call getMessage to retrieve the current message.
    function setMessage(string memory newMessage) public {
        message = newMessage;
        emit MessageUpdated(newMessage);
    }
    
    function getMessage() public view returns (string memory) {
        return message;
    }
}
