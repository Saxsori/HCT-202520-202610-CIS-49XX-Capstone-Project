import { ethers } from 'ethers';


export function currentEpoch(timestamp: number, intervalSeconds: number): number {
    return Math.floor(timestamp / 1000 / intervalSeconds) * intervalSeconds;
}

export function computeClaimId(householdId: string, epoch: number): string {
    return ethers.keccak256(
        ethers.AbiCoder.defaultAbiCoder().encode(['string', 'uint256'], [householdId, epoch])
    );
}
