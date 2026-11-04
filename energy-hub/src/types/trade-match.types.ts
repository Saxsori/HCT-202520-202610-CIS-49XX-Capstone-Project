import { type AddressLike } from 'ethers';

export interface TradeMatch {
	from: string;
	to: string;
	amount: number; // in kWh or watts, depending on the context
	price: number;
}

export interface TradeMatchWithAddress {
	from: AddressLike;
	to: AddressLike;
	amount: bigint;
	price: bigint;
}

export interface ResolvedMatch {
    from: AddressLike;
    to: AddressLike;
    amount: bigint;
    price: bigint;
    fromHouseholdId: string;
    toHouseholdId: string;
}