import { ref, onMounted, onUnmounted, watch, MaybeRefOrGetter, toValue } from 'vue';
import { io, Socket } from 'socket.io-client';

export interface EnergyUpdate {
	householdId: string;
	consumption: number;
	generation: number;
	net: number;
	timestamp: number;
}

export function useHouseholdWebSocket(householdId: MaybeRefOrGetter<string>, serverUrl: string) {
	const isConnected = ref(false);
	const latestData = ref<EnergyUpdate | null>(null);
	const error = ref<string | null>(null);
	let socket: Socket | null = null;

	const connect = (id: string) => {
		if (socket) {
			socket.disconnect();
			socket = null;
		}
		// Establish WebSocket connection with householdId as a query parameter
		// Using 'websocket' transport to ensure we are using WebSockets and not falling back to polling
		// This connection will trigger the server's middleware to associate this socket with the specified householdId, allowing us to receive updates for that household
		socket = io(serverUrl, {
			query: { householdId: id },
			transports: ['websocket'],
		});

		// Set up event listeners for connection status and incoming data
		// The 'connect' event indicates a successful connection to the WebSocket server, at which point we can set our connection status to true and clear any previous errors
		// The 'disconnect' event indicates that the connection has been lost, so we set our connection status to false
		// The 'connect_error' event captures any errors that occur during the connection attempt, allowing us to store the error message and update our connection status accordingly
		// The 'energy-update' event is emitted by the server whenever there is a new energy update for the household, and we update our latestData ref with the received data
		socket.on('connect', () => {
			console.log(`WebSocket connected for ${id}`);
			isConnected.value = true;
			error.value = null;
		});

		socket.on('disconnect', () => {
			isConnected.value = false;
		});

		socket.on('connect_error', (err) => {
			error.value = err.message;
			isConnected.value = false;
		});

		// Listen for energy updates from the server and update our latestData ref accordingly
		// This allows any component using this composable to reactively display the latest energy data for the household as it arrives in real-time
		socket.on('energy-update', (data: Partial<EnergyUpdate>) => {
			const merged = { ...latestData.value, ...data } as EnergyUpdate;
			if (merged.consumption !== undefined && merged.generation !== undefined) {
				merged.net = merged.generation - merged.consumption;
			}
			latestData.value = merged;
		});
	};

	const disconnect = () => {
		if (socket) socket.disconnect();
		socket = null;
		isConnected.value = false;
		latestData.value = null;
		error.value = null;
	};

	watch(
		() => toValue(householdId),
		(id) => {
			if (id) connect(id);
		},
		{ immediate: true }
	);

	onUnmounted(() => disconnect());

	return { isConnected, latestData, error, reconnect: connect };
}