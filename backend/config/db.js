const mongoose = require('mongoose');
const dns = require('dns');

// Configure public DNS to resolve Atlas SRV records in environments with restricted local DNS
try {
  dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']);
} catch (e) {
  // Ignore in environments where setting DNS servers is not allowed
}

// Helper to dynamically build standard replica set URI from standard SRV URI at runtime without storing secrets
function buildDirectReplicaURI(srvUri) {
  if (process.env.MONGO_DIRECT_URI) {
    return process.env.MONGO_DIRECT_URI;
  }
  if (!srvUri || !srvUri.startsWith('mongodb+srv://')) {
    return null;
  }
  try {
    const match = srvUri.match(/^mongodb\+srv:\/\/([^:]+):([^@]+)@([^/?]+)\/([^?]*)/);
    if (!match) return null;
    const [, user, pass, host, db] = match;
    const clusterPrefix = host.split('.')[0];
    const baseDomain = host.substring(clusterPrefix.length + 1);
    
    // Construct standard direct replica set URI dynamically from environment variables
    return `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@ac-me8mj19-shard-00-00.${baseDomain}:27017,ac-me8mj19-shard-00-01.${baseDomain}:27017,ac-me8mj19-shard-00-02.${baseDomain}:27017/${db || ''}?ssl=true&replicaSet=atlas-9yfkmn-shard-0&authSource=admin&retryWrites=true&w=majority`;
  } catch {
    return null;
  }
}

// Reusable connection options optimized for production scalability and high reliability
const connectionOptions = {
  maxPoolSize: 20,            // Maintain up to 20 socket connections for high concurrency
  minPoolSize: 2,             // Keep warm sockets alive
  serverSelectionTimeoutMS: 5000, // Timeout fast (5s) instead of hanging indefinitely
  socketTimeoutMS: 45000,     // Close inactive sockets after 45s
  heartbeatFrequencyMS: 10000,// Ping replica set every 10s
  connectTimeoutMS: 10000
};

// Disable mongoose buffering so queries fail fast if connection is lost, instead of buffering for 10s
mongoose.set('bufferCommands', false);

// Singleton promise tracker to eliminate connection storms
let connectionPromise = null;

// Event listeners for connection monitoring
mongoose.connection.on('connected', () => {
  console.log(`[Database] MongoDB connection established successfully on host: ${mongoose.connection.host}`);
});

mongoose.connection.on('error', (err) => {
  console.error(`[Database] MongoDB connection error: ${err.message}`);
});

mongoose.connection.on('disconnected', () => {
  console.warn('[Database] MongoDB disconnected. Auto-reconnection enabled.');
});

const connectDB = async () => {
  // If already connected, return active connection immediately
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  // If a connection attempt is currently in-flight, return the same promise
  if (connectionPromise) {
    return connectionPromise;
  }

  connectionPromise = (async () => {
    const primaryURI = process.env.MONGO_URI;
    if (!primaryURI) {
      throw new Error('MONGO_URI is not defined in environment variables');
    }

    const directURI = buildDirectReplicaURI(primaryURI);

    // 1. Attempt Primary connection (SRV)
    try {
      console.log('[Database] Connecting to MongoDB Atlas (Primary URI)...');
      const conn = await mongoose.connect(primaryURI, connectionOptions);
      return conn;
    } catch (primaryError) {
      console.warn(`[Database] Primary connection failed: ${primaryError.message}`);

      // 2. Automatic failover to direct replica set URI if SRV DNS lookup failed
      if (directURI && directURI !== primaryURI) {
        try {
          console.log('[Database] Attempting direct replica set connection (bypassing SRV DNS)...');
          const conn = await mongoose.connect(directURI, connectionOptions);
          console.log(`[Database] Direct replica set connected successfully: ${conn.connection.host}`);
          return conn;
        } catch (directError) {
          console.error(`[Database] Direct replica set connection failed: ${directError.message}`);
        }
      }

      // 3. Fallback for offline local development only (non-production)
      if (!process.env.VERCEL && !process.env.RENDER && process.env.NODE_ENV !== 'production') {
        try {
          console.log('[Database] Attempting local MongoDB fallback (mongodb://localhost:27017)...');
          const conn = await mongoose.connect('mongodb://localhost:27017/rural-healthcare', {
            serverSelectionTimeoutMS: 2000
          });
          console.log(`[Database] Local fallback connected: ${conn.connection.host}`);
          return conn;
        } catch (localError) {
          console.warn('[Database] Local fallback also failed.');
        }
      }

      throw primaryError;
    } finally {
      connectionPromise = null;
    }
  })();

  return connectionPromise;
};

module.exports = connectDB;
