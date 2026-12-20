import 'dotenv/config';
import dns from 'node:dns';
import mongoose from 'mongoose';

declare global {
  var _mongoConnectPromise: Promise<typeof mongoose> | undefined;
}

export async function connectMongo(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('MONGODB_URI must be set in environment variables.');
  }

  if (uri.startsWith('mongodb+srv://')) {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  }

  if (!global._mongoConnectPromise) {
    global._mongoConnectPromise = mongoose
      .connect(uri, {
        family: 4,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 10000,
      })
      .catch((err) => {
        global._mongoConnectPromise = undefined;
        throw err;
      });
  }

  return global._mongoConnectPromise;
}

export { mongoose };
