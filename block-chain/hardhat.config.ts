import { configVariable, defineConfig } from "hardhat/config"
import hardhatEthers from "@nomicfoundation/hardhat-ethers";
import hardhatToolboxMochaEthersPlugin from "@nomicfoundation/hardhat-toolbox-mocha-ethers";


export default defineConfig({
	plugins: [hardhatEthers, hardhatToolboxMochaEthersPlugin],
	solidity: {
		profiles: {
			default: {
				version: "0.8.28",
			},
			production: {
				version: "0.8.28",
				settings: {
					optimizer: {
						enabled: true,
						runs: 200,
					},
				},
			},
		},
	},
	networks: {
		hardhatMainnet: {
			type: "edr-simulated",
			chainType: "l1",
		},
		hardhatOp: {
			type: "edr-simulated",
			chainType: "op",
		},
		localhost: {
			type: "http",
			url: "http://127.0.0.1:8545",
		},
		docker: {
			type: "http",
			url: "http://hardhat:8545",
		},
		sepolia: {
			type: "http",
			chainType: "l1",
			url: configVariable("SEPOLIA_RPC_URL"),
			accounts: [
				configVariable("PRIVATE_KEY_R"),
				configVariable("PRIVATE_KEY_1"),
				configVariable("PRIVATE_KEY_2"),
			]
		},
	},
});