pragma solidity ^0.8.0;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/access/Ownable.sol";


contract EnergyToken is ERC20, ERC20Burnable, Ownable {
	// we identify the max supply as a hard ceiling on total supply. and we do that to ensure that the total supply of the token can never exceed a certain amount, which can help to maintain its value and prevent inflation.
	// without a max supply, the owner could mint an unlimited number of tokens, which could lead to inflation and devaluation of the token.
	uint256 public immutable MAX_SUPPLY;

	event Minted(address indexed to, uint256 amount);

	// The constructor takes two parameters: the initial supply of tokens to mint, and the maximum supply of tokens that can ever exist.
	constructor(
		uint256 initialSupply,
		uint256 maxSupply
	) ERC20("EnergyToken", "ETK") Ownable(msg.sender) {
		require(initialSupply <= maxSupply, "EnergyToken: initial supply exceeds cap");
		MAX_SUPPLY = maxSupply;
		if (initialSupply > 0) {
			_mint(msg.sender, initialSupply);
		}
	}

	function mint(address to, uint256 amount) external onlyOwner {
		require(totalSupply() + amount <= MAX_SUPPLY, "EnergyToken: cap exceeded");
		_mint(to, amount);
		emit Minted(to, amount);
	}

	function decimals() public pure override returns (uint8) {
		return 18;
	}
}