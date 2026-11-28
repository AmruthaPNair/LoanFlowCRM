const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let memoryServer;

async function connectDB(uri = process.env.MONGO_URI) {
  if (!uri) {
    if (process.env.NODE_ENV === 'production') throw new Error('MONGO_URI must be configured in production');
    memoryServer = await MongoMemoryServer.create();
    uri = memoryServer.getUri();
  }
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
  console.log(`MongoDB connected: ${mongoose.connection.host}`);
}

module.exports = connectDB;
module.exports.stopMemoryServer = async () => {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
};
