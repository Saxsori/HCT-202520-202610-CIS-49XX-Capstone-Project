import { ethers } from 'ethers';
import type { AddressLike } from 'ethers/address';



export interface TradeMatchWithAddress {
	from: AddressLike;
	to: AddressLike;
	amount: bigint;
	price: bigint;
}

export function encodeTransfers(transfers: TradeMatchWithAddress[]): string {
	// abi coder expects an array of tuples, so we need to convert our array of objects into the correct format.
	// defaultAbiCoder can encode complex data structures, and we specify the type as an array of tuples with the structure (string, string, uint256) corresponding to from, to, and amount.
	const abiCoder = ethers.AbiCoder.defaultAbiCoder();

	// Map each object to a positional array [from, to, amount]
	// This transformation is necessary because the ABI encoding expects data in a specific format, 
	// and we need to ensure that our data matches the expected structure for the smart contract function we are calling.
	// the expected format abi encoding is an array of tuples, where each tuple contains the from address, to address, and amount.
	const transferArrays = transfers.map(t => [t.from, t.to, t.amount, t.price]);
	// The abiCoder.encode function takes the specified type and the data to encode, and returns a hexadecimal string that represents the encoded data.
	// By encoding the transfers in this way, we can ensure that the data is correctly formatted for on-chain verification and can be used to compute the correct hash for the batch of matches.
	return abiCoder.encode(['tuple(address,address,uint256,uint256)[]'], [transferArrays]);
}