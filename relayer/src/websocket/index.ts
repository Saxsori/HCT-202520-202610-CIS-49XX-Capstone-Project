// websocket/index.ts
import { Server as SocketServer } from 'socket.io';
import { Server as HttpServer } from 'http';

let io: SocketServer | null = null;

export function initWebSocket(httpServer: HttpServer) {
  io = new SocketServer(httpServer, {
    cors: { origin: "*" } // configure as needed
  });

  // Middleware: require householdId
  io.use((socket, next) => {
    const householdId = socket.handshake.query.householdId as string;
    if (!householdId) {
      return next(new Error("householdId required"));
    }
    socket.data.householdId = householdId;
    next();
  });

  io.on('connection', (socket) => {
    const householdId = socket.data.householdId;
    console.log(`Household ${householdId} connected (${socket.id})`);
    socket.join(householdId);  // join a room named by householdId

    socket.on('disconnect', () => {
      console.log(`Household ${householdId} disconnected`);
    });
  });

  return io;
}

// Function to send update to a specific household
export function sendEnergyUpdate(householdId: string, data: any) {
  if (!io) {
    console.error('WebSocket not initialized');
    return;
  }
  io.to(householdId).emit('energy-update', data);
}
