import { ethers } from 'ethers';
import { env } from '../config/env';
import EnergyMintAttestorAbi from '../contracts/EnergyMintAttestor.json';
import EnergyTokenAbi from '../contracts/EnergyToken.json';
import EnergySettlementAbi from '../contracts/EnergySettlement.json';
import PaymentTokenAbi from '../contracts/PaymentToken.json';
import deployment from '../contracts/contract-address.json';

const EMA = deployment.EnergyMintAttestor;
const ET = deployment.EnergyToken;
const ES = deployment.EnergySettlement;
const PT = deployment.PaymentToken;

export const provider = new ethers.JsonRpcProvider(env.ethereumRpcUrl);
const baseWallet = new ethers.Wallet(env.relayerPrivateKey, provider);
export const relayerSigner = new ethers.NonceManager(baseWallet);


export const tokenContractWritter = new ethers.Contract(ET, EnergyTokenAbi.abi, relayerSigner);
export const minAttestorContractWritter = new ethers.Contract(EMA, EnergyMintAttestorAbi.abi, relayerSigner);
export const settlementContractWritter = new ethers.Contract(ES, EnergySettlementAbi.abi, relayerSigner);
export const paymentContractWritter = new ethers.Contract(PT, PaymentTokenAbi.abi, relayerSigner);


export const tokenContractReader = new ethers.Contract(ET, EnergyTokenAbi.abi, provider);
export const minAttestorContractReader = new ethers.Contract(EMA, EnergyMintAttestorAbi.abi, provider);
export const settlementContractReader = new ethers.Contract(ES, EnergySettlementAbi.abi, provider);
export const paymentContractReader = new ethers.Contract(PT, PaymentTokenAbi.abi, provider);