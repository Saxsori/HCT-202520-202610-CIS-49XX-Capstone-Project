import { ethers } from 'ethers';
import { useWallet } from './useWallet';
import PaymentTokenAbi from '@/contracts/PaymentToken.json';
import EnergyTokenAbi from '@/contracts/EnergyToken.json';
import deployment from '@/contracts/contract-address.json';

const PAYMENT_TOKEN_ADDRESS = deployment.PaymentToken;
const ENERGY_TOKEN_ADDRESS = deployment.EnergyToken;
const SETTLEMENT_ADDRESS = deployment.EnergySettlement;

export function useOnboarding() {
    const { getSigner } = useWallet();

    async function approveTokensForTrading(): Promise<boolean> {
        const signer = await getSigner();

        const paymentToken = new ethers.Contract(PAYMENT_TOKEN_ADDRESS, PaymentTokenAbi.abi, signer);
        const energyToken = new ethers.Contract(ENERGY_TOKEN_ADDRESS, EnergyTokenAbi.abi, signer);

		const network = await (await signer.provider).getNetwork();
		console.log('MetaMask chainId:', network.chainId);
        try {
            const userAddress = await signer.getAddress();

            const paymentAllowance = await paymentToken.allowance(userAddress, SETTLEMENT_ADDRESS);
            if (paymentAllowance < ethers.MaxUint256 / 2n) {
                const tx1 = await paymentToken.approve(SETTLEMENT_ADDRESS, ethers.MaxUint256);
                await tx1.wait();
            }

            const energyAllowance = await energyToken.allowance(userAddress, SETTLEMENT_ADDRESS);
            if (energyAllowance < ethers.MaxUint256 / 2n) {
                const tx2 = await energyToken.approve(SETTLEMENT_ADDRESS, ethers.MaxUint256);
                await tx2.wait();
            }
        } catch (error) {
            console.error('Error approving tokens for trading:', error);
            throw new Error('Failed to approve tokens for trading');
        }

        console.log('Tokens approved for trading successfully');
        return true;
    }

	async function checkAllowance(): Promise<{ paymentTokenApproved: boolean; energyTokenApproved: boolean }> {
		const signer = await getSigner();
		const userAddress = await signer.getAddress();
		const paymentToken = new ethers.Contract(PAYMENT_TOKEN_ADDRESS, PaymentTokenAbi.abi, signer);
		const energyToken = new ethers.Contract(ENERGY_TOKEN_ADDRESS, EnergyTokenAbi.abi, signer);

		const paymentAllowance = await paymentToken.allowance(userAddress, SETTLEMENT_ADDRESS);
		const energyAllowance = await energyToken.allowance(userAddress, SETTLEMENT_ADDRESS);

		console.log('Payment Token Allowance:', paymentAllowance);
		console.log('Energy Token Allowance:', energyAllowance);

		return {
			paymentTokenApproved: paymentAllowance >= ethers.MaxUint256 / 2n,
			energyTokenApproved: energyAllowance >= ethers.MaxUint256 / 2n
		};
	}

    return { approveTokensForTrading, checkAllowance };
}