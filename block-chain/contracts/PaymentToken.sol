pragma solidity ^0.8.0;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

contract PaymentToken is ERC20, ERC20Burnable, Ownable {
	event Minted(address indexed to, uint256 amount);

	constructor() ERC20("PaymentToken", "PTK") Ownable(msg.sender) {}

	function mint(address to, uint256 amount) external onlyOwner {
		_mint(to, amount);
		emit Minted(to, amount);
	}

	function decimals() public pure override returns (uint8) {
		return 18;
	}
}