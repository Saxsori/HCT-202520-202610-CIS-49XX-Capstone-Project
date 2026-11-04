const express = require("express")
const http = require("http")
const { Server } = require("socket.io")
const app = express()
const server = http.createServer(app)
const ENERGYHUB_URL_DOCKER = import.meta.env.VITE_ENERGYHUB_URL

const io = new Server(server, {
  cors: { origin: "*" }
})

let energyData = {
  generation: 300,
  consumption: 120,
  net: 180
}

// simulate live updates
setInterval(() => {
  energyData.generation += Math.floor(Math.random() * 10 - 5)
  energyData.consumption += Math.floor(Math.random() * 10 - 5)
  energyData.net = energyData.generation - energyData.consumption

  io.emit("energy-update", energyData)
}, 3000)

io.on("connection", (socket) => {
  console.log("Client connected")

  socket.emit("energy-update", energyData)
})

server.listen(3000, () => {
  console.log(`Socket server running on \`${ENERGYHUB_URL_DOCKER}\``)
})