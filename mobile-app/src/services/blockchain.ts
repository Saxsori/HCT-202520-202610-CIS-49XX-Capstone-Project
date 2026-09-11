import Web3 from "web3"
import contractJson from "@/contracts/EnergySettlement.json"
import addressJson from "@/contracts/contract-address.json"

// ⚡ WebSocket provider (REQUIRED for events)
const WS_URL = "ws://127.0.0.1:8545"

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