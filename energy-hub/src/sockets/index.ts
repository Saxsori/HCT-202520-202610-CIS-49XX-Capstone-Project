import { Server as SocketServer } from 'socket.io';
import { Server as HttpServer } from 'http';

let io: SocketServer | null = null;

export function initWebSocket(httpServer: HttpServer) {
	io = new SocketServer(httpServer, { cors: { origin: '*' } }); // configure as needed

	io.use((socket, next) => {
		const householdId = socket.handshake.query.householdId as string;
		if (!householdId) return next(new Error('householdId required'));
		socket.data.householdId = householdId;
		next();
	});

	io.on('connection', socket => {
		const householdId = socket.data.householdId;
		console.log(`[EnergyHub]Household ${householdId} connected (${socket.id})`);
		socket.join(householdId);
		socket.on('disconnect', () => console.log(`[EnergyHub]Household ${householdId} disconnected`));
	});

	return io;
}

export function sendEnergyUpdate(householdId: string, data: unknown) {
	if (!io) return console.error('WebSocket not initialized');
	io.to(householdId).emit('energy-update', data);
}