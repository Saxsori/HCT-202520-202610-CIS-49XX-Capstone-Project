pragma solidity ^0.8.0;

contract EnergyMintAttestor {
	address[] public attestors;
	mapping(address => bool) public isAttestor;
	uint256 public threshold;
	address public tokenAddress;

	struct Claim {
		address household;
		uint256 energyAmount;
		bool executed;
		uint256 approvalCount;
		bytes data;
		bool rejected;
		uint256 rejectionCount;
	}

	mapping(uint256 => Claim) public claims;

	mapping(uint256 => mapping(address => bool)) public hasAttested;

	modifier onlyAttestor() {
		require(isAttestor[msg.sender], "not an attestor");
		_;
	}

	event ClaimSubmission(uint256 indexed claimId);
	event ClaimApproval(uint256 indexed claimId, address indexed attestor);
	event ClaimExecution(uint256 indexed claimId, address indexed household, uint256 energyAmount);
	event ClaimApproved(uint256 indexed claimId, address indexed household, uint256 energyAmount);
	event ClaimRejected(uint256 indexed claimId, address indexed household, uint256 energyAmount);

	constructor(address _tokenAddress, address[] memory _attestors, uint256 _threshold) {
		require(_tokenAddress != address(0), "invalid token address");
		require(_attestors.length > 0, "attestors cannot be empty");
		require(_threshold > 0, "threshold cannot be zero");
		require(_threshold <= _attestors.length, "threshold cannot exceed attestor count");
		tokenAddress = _tokenAddress;
		for (uint256 i = 0; i < _attestors.length; i++) {
			address attestor = _attestors[i];
			require(attestor != address(0), "invalid attestor");
			require(!isAttestor[attestor], "attestor not unique");
			isAttestor[attestor] = true;
			attestors.push(attestor);
		}
		threshold = _threshold;
	}

	function submitClaim(uint256 claimId, address _household, uint256 _energyAmount, bytes memory _data) external onlyAttestor {
		require(claims[claimId].household == address(0), "claim already exists");

		claims[claimId] = Claim({
			household: _household,
			energyAmount: _energyAmount,
			executed: false,
			approvalCount: 0,
			data: _data,
			rejected: false,
			rejectionCount: 0
		});
		emit ClaimSubmission(claimId);
	}

	function approveClaim(uint256 claimId) external onlyAttestor {
		Claim storage claim = claims[claimId];
		require(claim.household != address(0), "claim does not exist");
		require(!claim.rejected, "claim has been rejected");
		require(!claim.executed, "claim already executed");
		require(!hasAttested[claimId][msg.sender], "already attested");

		hasAttested[claimId][msg.sender] = true;
		claim.approvalCount += 1;

		emit ClaimApproval(claimId, msg.sender);
		if (claim.approvalCount == threshold) {
			emit ClaimApproved(claimId, claim.household, claim.energyAmount);
		}
	}

	function executeClaim(uint256 claimId) external {
		Claim storage claim = claims[claimId];
		require(claim.household != address(0), "claim does not exist");
		require(!claim.rejected, "claim has been rejected");
		require(!claim.executed, "claim already executed");
		require(claim.approvalCount >= threshold, "not enough approvals");

		claim.executed = true;

		(bool success, ) = tokenAddress.call(claim.data);
		require(success, "claim execution failed");

		emit ClaimExecution(claimId, claim.household, claim.energyAmount);
	}

	function rejectClaim(uint256 claimId) external onlyAttestor {
		Claim storage claim = claims[claimId];
		require(claim.household != address(0), "claim does not exist");
		require(!claim.executed, "claim already executed");
		require(!claim.rejected, "claim already rejected");
		require(!hasAttested[claimId][msg.sender], "already attested");

		hasAttested[claimId][msg.sender] = true;
		claim.rejectionCount += 1;

		if (claim.rejectionCount > attestors.length - threshold) {
			claim.rejected = true;
			emit ClaimRejected(claimId, claim.household, claim.energyAmount);
		}
	}
}