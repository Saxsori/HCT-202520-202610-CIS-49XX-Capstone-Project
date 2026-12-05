import { ethers } from 'ethers';
import { useWallet } from './useWallet';
import PaymentTokenAbi from '@/contracts/PaymentToken.json';
import EnergyTokenAbi from '@/contracts/EnergyToken.json';
import deployment from '@/contracts/contract-address.json';

const PAYMENT_TOKEN_ADDRESS = deployment.PaymentToken;
const ENERGY_TOKEN_ADDRESS = deployment.EnergyToken;
const SETTLEMENT_ADDRESS = deployment.EnergySettlement;

const SEPOLIA_CHAIN_ID = 11155111n;

// Amounts the settlement contract may spend. Adjust to your needs/decimals.
const PAYMENT_APPROVAL_AMOUNT = ethers.parseUnits('1000', 18);
const ENERGY_APPROVAL_AMOUNT = ethers.parseUnits('1000', 18);

// Module-level guard: shared across hook instances and StrictMode double-invocations
let approvalInFlight: Promise<boolean> | null = null;

export function useOnboarding() {
    const { getSigner } = useWallet();

    async function assertCorrectNetwork(signer: ethers.Signer) {
        const provider = signer.provider;
        if (!provider) throw new Error('No provider available');
        const { chainId } = await provider.getNetwork();
        if (chainId !== SEPOLIA_CHAIN_ID) {
            throw new Error(`Wrong network (chainId ${chainId}). Please switch MetaMask to Sepolia.`);
        }
    }

    async function ensureAllowance(
        token: ethers.Contract,
        owner: string,
        amount: bigint,
        label: string
    ) {
        const current: bigint = await token.allowance(owner, SETTLEMENT_ADDRESS);
        if (current >= amount) return;

        try {
            const tx = await token.approve(SETTLEMENT_ADDRESS, amount);
            await tx.wait();
        } catch (error: any) {
            if (error?.code === 'ACTION_REJECTED') {
                throw new Error(`You rejected the ${label} approval in MetaMask`);
            }
            // Stale/duplicate nonce: the approve may already have been mined
            if (error?.code === 'NONCE_EXPIRED') {
                const after: bigint = await token.allowance(owner, SETTLEMENT_ADDRESS);
                if (after >= amount) return;
                throw new Error(
                    `${label} approval failed due to a stale nonce. In MetaMask, go to Settings → Advanced → Clear activity tab data, then retry.`
                );
            }
            throw error;
        }
    }

    async function approveTokensForTrading(): Promise<boolean> {
        if (approvalInFlight) return approvalInFlight;

        approvalInFlight = (async () => {
            const signer = await getSigner();
            await assertCorrectNetwork(signer);

            const userAddress = await signer.getAddress();
            const paymentToken = new ethers.Contract(PAYMENT_TOKEN_ADDRESS, PaymentTokenAbi, signer);
            const energyToken = new ethers.Contract(ENERGY_TOKEN_ADDRESS, EnergyTokenAbi, signer);

            // Sequential on purpose: each tx must be mined before the next nonce is used
            await ensureAllowance(paymentToken, userAddress, PAYMENT_APPROVAL_AMOUNT, 'payment token');
            await ensureAllowance(energyToken, userAddress, ENERGY_APPROVAL_AMOUNT, 'energy token');

            console.log('Tokens approved for trading successfully');
            return true;
        })();

        try {
            return await approvalInFlight;
        } catch (error) {
            console.error('Error approving tokens for trading:', error);
            throw error; // keep the original, more specific message
        } finally {
            approvalInFlight = null;
        }
    }

    async function checkAllowance(): Promise<{
        paymentTokenApproved: boolean;
        energyTokenApproved: boolean;
    }> {
        const signer = await getSigner();
        const userAddress = await signer.getAddress();
        const paymentToken = new ethers.Contract(PAYMENT_TOKEN_ADDRESS, PaymentTokenAbi, signer);
        const energyToken = new ethers.Contract(ENERGY_TOKEN_ADDRESS, EnergyTokenAbi, signer);

        const [paymentAllowance, energyAllowance]: [bigint, bigint] = await Promise.all([
            paymentToken.allowance(userAddress, SETTLEMENT_ADDRESS),
            energyToken.allowance(userAddress, SETTLEMENT_ADDRESS),
        ]);

        return {
            paymentTokenApproved: paymentAllowance >= PAYMENT_APPROVAL_AMOUNT,
            energyTokenApproved: energyAllowance >= ENERGY_APPROVAL_AMOUNT,
        };
    }

    return { approveTokensForTrading, checkAllowance };
}