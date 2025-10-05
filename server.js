import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { MongoClient } from "mongodb";

// Load local .env (optional)
dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// Use Render's dynamic PORT
const PORT = process.env.PORT || 10000;

// MongoDB connection
const MONGO_URI = process.env.MONGO_URI;
if (!MONGO_URI) {
  console.error("❌ MONGO_URI not set in environment variables");
  process.exit(1);
}

// Connect to MongoDB Atlas
const client = new MongoClient(MONGO_URI);
await client.connect();
console.log("✅ Connected to MongoDB");

const db = client.db("chatApp");
const messages = db.collection("tempMessages");

// TTL index: auto-delete messages after 24 hours
await messages.createIndex({ createdAt: 1 }, { expireAfterSeconds: 86400 });

// Health check
app.get("/", (req, res) => {
  res.send("💬 P2P Chat Backend is running successfully!");
});

// Store message when recipient is offline
app.post("/storeMessage", async (req, res) => {
  try {
    const { from, to, payload } = req.body;
    if (!from || !to || !payload)
      return res.status(400).send("Missing required fields");

    await messages.insertOne({
      from,
      to,
      payload,
      delivered: false,
      createdAt: new Date(),
    });

    res.status(200).send("Message stored temporarily");
  } catch (error) {
    console.error("❌ Error storing message:", error);
    res.status(500).send("Internal server error");
  }
});

// Fetch undelivered messages and delete after delivery
app.get("/fetchMessages", async (req, res) => {
  try {
    const { userId } = req.query;
    if (!userId) return res.status(400).send("Missing userId");

    const userMessages = await messages.find({ to: userId }).toArray();

    if (userMessages.length > 0) {
      await messages.deleteMany({ to: userId });
    }

    res.json(userMessages);
  } catch (error) {
    console.error("❌ Error fetching messages:", error);
    res.status(500).send("Internal server error");
  }
});

// Start server
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
