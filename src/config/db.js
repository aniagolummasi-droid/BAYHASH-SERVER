import mongoose from 'mongoose';

const cache = globalThis.__bayhashMongooseCache || (globalThis.__bayhashMongooseCache = {
	connection: null,
	connectionPromise: null,
	uri: null,
});

export async function connectDB() {
	const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
	if (!uri) throw new Error('MONGODB_URI (or legacy MONGO_URI) is required');

	if (cache.connection && cache.uri === uri && mongoose.connection.readyState === 1) {
		return cache.connection;
	}
	if (cache.connectionPromise && cache.uri === uri) {
		return cache.connectionPromise;
	}

	cache.uri = uri;
	cache.connectionPromise = mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 })
		.then((connection) => {
			cache.connection = connection;
			console.log('MongoDB connected');
			return connection;
		})
		.catch((error) => {
			cache.connection = null;
			cache.connectionPromise = null;
			cache.uri = null;
			throw error;
		});

	return cache.connectionPromise;
}
