import time
import random
import json
from web3 import Web3

# Connect to local Hardhat node
w3 = Web3(Web3.HTTPProvider("http://127.0.0.1:8545"))
assert w3.is_connected(), "Failed to connect to blockchain"

# Load ABI from the JSON file (make sure path is correct)
with open("contracts/EnergyTracker.json", "r") as f:
    contract_data = json.load(f)
    CONTRACT_ABI = contract_data["abi"]   # assumes JSON has "abi" key

# Replace with your deployed contract address
# CONTRACT_ADDRESS = "0x5FbDB2315678afecb367f032d93F642f64180aa3"

with open("contracts/contract-address.json", "r") as f:
    contract_data = json.load(f)
    CONTRACT_ADDRESS = contract_data["EnergyTracker"]

contract = w3.eth.contract(address=CONTRACT_ADDRESS, abi=CONTRACT_ABI)

# Hardhat first account private key (for demo only)
PRIVATE_KEY = "0xea6c44ac03bff858b476bba40716402b03e41b8e97e276d1baec7c37d42484a0"
account = w3.eth.account.from_key(PRIVATE_KEY)

print("Sending random energy data every 5 seconds...")

while True:
    generation = random.randint(0, 5000)
    consumption = random.randint(0, 3000)
    timestamp = int(time.time())

    print(f"Preparing tx: gen={generation}W, cons={consumption}W, time={timestamp}")

    # REPORT ENERGY TX
    tx = contract.functions.reportEnergy(
        generation, consumption, timestamp
    ).build_transaction({
        "from": account.address,
        "nonce": w3.eth.get_transaction_count(account.address),
        "gas": 100000,
        "gasPrice": w3.eth.gas_price
    })

    signed_tx = account.sign_transaction(tx)
    tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
    print(f"Tx sent: {tx_hash.hex()}")
    
    time.sleep(5)

    # # deterministic transfer logic (consistent system)
    # surplus = generation - consumption

    # if surplus > 0:
    #     amount = surplus
    #     timestamp = int(time.time())

    #     print(f"Preparing transfer: amount={amount}, time={timestamp}")

    #     tx = contract.functions.transferEnergy(
    #         amount, timestamp
    #     ).build_transaction({
    #         "from": account.address,
    #         "nonce": w3.eth.get_transaction_count(account.address),
    #         "gas": 100000,
    #         "gasPrice": w3.eth.gas_price
    #     })

    #     signed_tx = account.sign_transaction(tx)
    #     tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)

    #     print(f"Transfer Tx sent: {tx_hash.hex()}")

