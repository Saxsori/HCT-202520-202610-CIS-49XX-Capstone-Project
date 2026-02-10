// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.28;

contract MessageStorage {
    string private message;
    
    event MessageUpdated(string newMessage);
    
    constructor() {
        message = "Hello from Hardhat!";
    }
    
    function setMessage(string memory newMessage) public {
        message = newMessage;
        emit MessageUpdated(newMessage);
    }
    
    function getMessage() public view returns (string memory) {
        return message;
    }
}
