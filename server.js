const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const cors = require("cors");
const { MongoClient, ObjectId } = require("mongodb");

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;

// MongoDB connection
const mongoUri = process.env.MONGO_URI;
const client = new MongoClient(mongoUri);
let messagesCollection;

async function initMongo() {
    await client.connect();
    const db = client.db("chatapp");
    messagesCollection = db.collection("messages");
    console.log("MongoDB connected");
}
initMongo().catch(console.error);

// HTTP server
const server = http.createServer(app);

// WebSocket server for signaling
const wss = new WebSocket.Server({ server });

// Connected clients: username -> ws
const clients = {};

wss.on("connection", (ws) => {
    console.log("New WebSocket connection");

    ws.on("message", async (message) => {
        try {
            const data = JSON.parse(message);

            switch (data.type) {
                case "login":
                    // Save client connection
                    clients[data.username] = ws;
                    ws.username = data.username;
                    ws.send(JSON.stringify({ type: "login", success: true }));
                    console.log(`User logged in: ${data.username}`);
                    break;

                case "offer":
                case "answer":
                case "candidate":
                    // Forward to target peer
                    const target = clients[data.target];
                    if (target) {
                        target.send(JSON.stringify(data));
                        console.log(`Forwarded ${data.type} from ${ws.username} to ${data.target}`);
                    }
                    break;

                case "leave":
                    delete clients[ws.username];
                    console.log(`User left: ${ws.username}`);
                    break;

                default:
                    console.log("Unknown message type:", data.type);
            }
        } catch (err) {
            console.error("Error parsing message:", err);
        }
    });

    ws.on("close", () => {
        if (ws.username && clients[ws.username]) {
            delete clients[ws.username];
            console.log(`Connection closed: ${ws.username}`);
        }
    });
});

// -------------------- MongoDB REST Endpoints --------------------

// Store message temporarily
app.post("/storeMessage", async (req, res) => {
    try {
        const { from, to, payload, createdAt } = req.body;
        await messagesCollection.insertOne({ from, to, payload, createdAt });
        res.json({ success: true });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// Fetch pending messages for a user and delete after retrieval
app.get("/fetchMessages", async (req, res) => {
    try {
        const userId = req.query.userId;
        if (!userId) return res.json([]);

        const messages = await messagesCollection.find({ to: userId }).toArray();
        await messagesCollection.deleteMany({ to: userId });
        res.json(messages);
    } catch (err) {
        console.error(err);
        res.status(500).json([]);
    }
});

// -------------------- Start Server --------------------
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
