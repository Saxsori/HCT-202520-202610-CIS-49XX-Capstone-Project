// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

contract EnergyTrading {

    struct Household {
        string householdId;
        uint priorityScore;
        uint currentGeneration;
        uint currentConsumption;
        int currentNetPower;
        uint totalShared;
        uint totalReceived;
        uint contributionScore;
        bool isRegistered;
    }

    mapping(address => Household) public households;

    event EnergyStatusUpdated(address household, uint generation, uint consumption, int netPower);
    event EnergyTransferred(address from, address to, uint amount);

    address public admin;

    constructor() {
        admin = msg.sender;
    }

    modifier onlyAdmin() {
        require(msg.sender == admin, "Not admin");
        _;
    }

    function registerHousehold(address wallet, string memory id, uint priority) public onlyAdmin {
        households[wallet] = Household(
            id,
            priority,
            0,
            0,
            0,
            0,
            0,
            0,
            true
        );
    }

    function reportEnergyStatus(uint generation, uint consumption) public {
        require(households[msg.sender].isRegistered, "Not registered");

        Household storage h = households[msg.sender];

        h.currentGeneration = generation;
        h.currentConsumption = consumption;
        h.currentNetPower = int(generation) - int(consumption);

        emit EnergyStatusUpdated(msg.sender, generation, consumption, h.currentNetPower);
        
    }

    function getHousehold(address wallet) public view returns (Household memory) {
        return households[wallet];
    }
}