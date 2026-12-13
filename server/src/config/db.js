const mongoose = require('mongoose');
const env = require('./env');

// Only set custom DNS in local non-serverless dev if needed
if (!process.env.VERCEL && process.env.NODE_ENV === 'development') {
  try {
    const dns = require('dns');
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  } catch (e) {}
}

let memServer = null;
let connectionPromise = null;

const autoSeedIfEmpty = async () => {
  if (process.env.NODE_ENV !== 'development' || process.env.VERCEL || process.env.ALLOW_DEMO_SEED !== 'true' ||
      !['127.0.0.1', 'localhost', '::1'].includes(mongoose.connection.host)) {
    return;
  }
  try {
    const Medicine = require('../models/Medicine');
    const count = await Medicine.countDocuments();
    if (count === 0) {
      console.log('[MongoDB] Empty catalog detected. Running initial database seed...');
      const seedDatabase = require('../seed/seed');
      await seedDatabase(false);
      console.log('[MongoDB] ✅ Database auto-seed completed successfully.');
    } else {
      console.log(`[MongoDB] Catalog ready with ${count} master medicines.`);
    }

    const Promotion = require('../models/Promotion');
    const promoCount = await Promotion.countDocuments();
    if (promoCount === 0) {
      const seedPromotions = require('../seed/seedPromotions');
      await seedPromotions();
    }
  } catch (seedErr) {
    console.warn('[MongoDB] Auto-seed check warning:', seedErr.message);
  }
};

const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  if (connectionPromise) {
    return connectionPromise;
  }

  connectionPromise = (async () => {
    // Step 1: Try connecting to primary URI (Atlas or local)
    try {
      console.log('[MongoDB] Connecting to configured database...');
      const conn = await mongoose.connect(env.MONGO_URI, {
        // Explicit Node adapter also works in Jest's VM and serverless bundles.
        runtimeAdapters: { os: require('node:os') },
        autoIndex: false, maxPoolSize: 10, minPoolSize: 0,
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 10000,
      });
      console.log(`[MongoDB] ✅ Connected successfully: ${conn.connection.host}`);
      await autoSeedIfEmpty();
      return conn;
    } catch (error) {
      connectionPromise = null;
      console.error('[MongoDB] Connection failed:', error.name);

      if (error.message.includes('Could not connect to any servers') || error.message.includes('whitelist') || error.message.includes('buffering timed out')) {
        console.warn('\n-------------------------------------------------------------');
        console.warn('⚠️  MONGODB ATLAS IP WHITELIST NOTICE:');
        console.warn('   Check the Atlas network allowlist for this deployment and database credentials.');
        console.warn('-------------------------------------------------------------\n');
      }

      // Step 2: Fallback to embedded In-Memory MongoDB if available (dev only)
      if (!process.env.VERCEL && process.env.NODE_ENV === 'development' && process.env.ALLOW_IN_MEMORY_DB === 'true') {
        try {
          console.log('[MongoDB] Attempting to launch embedded In-Memory database engine fallback...');
          let MongoMemoryReplSet;
          try {
            ({ MongoMemoryReplSet } = require('mongodb-memory-server'));
          } catch (requireErr) {
            throw new Error('mongodb-memory-server not installed (production mode)');
          }
          if (!memServer) {
            memServer = await MongoMemoryReplSet.create({
              replSet: { count: 1, dbName: 'medirush' }
            });
          }
          const memUri = memServer.getUri();
          console.log(`[MongoDB] Embedded engine started at: ${memUri}`);
          const conn = await mongoose.connect(memUri, { autoIndex: true });
          console.log('[MongoDB] ✅ Connected to embedded In-Memory database!');
          
          if (process.env.ALLOW_DEMO_SEED === 'true') {
            const seedDatabase = require('../seed/seed');
            await seedDatabase(false);
            console.log('[MongoDB] ✅ In-Memory database fully seeded with all medicines, pharmacies & accounts!');
          }
          return conn;
        } catch (memErr) {
          console.warn(`[MongoDB] In-memory fallback error: ${memErr.message}`);
        }
      }

      throw error;
    }
  })().finally(() => { connectionPromise = null; });

  return connectionPromise;
};

module.exports = connectDB;
