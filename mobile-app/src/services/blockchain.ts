import Web3 from "web3"
import contractJson from "@/contracts/EnergySettlement.json"
import addressJson from "@/contracts/contract-address.json"

const RPC_HOST = import.meta.env.VITE_RPC_HOST!
const WS_URL = `ws://${RPC_HOST}`

export const web3 = new Web3(
  new Web3.providers.WebsocketProvider(WS_URL)
)

// ⚡ Contract instance
export const contract = new web3.eth.Contract(
  contractJson.abi as any,
  addressJson.EnergySettlement
)

/**
 * ⚡ Subscribe to EnergyStatusUpdated events
 * Clean + stable version (no TS errors)
 */
export const subscribeEnergyUpdates = (callback: (data: any) => void) => {
  const subscription: any = contract.events.EnergyStatusUpdated()

  subscription.on("data", (event: any) => {
    callback(event.returnValues)
  })

  subscription.on("error", (err: any) => {
    console.error("⚡ Event error:", err)
  })

  return subscription
}