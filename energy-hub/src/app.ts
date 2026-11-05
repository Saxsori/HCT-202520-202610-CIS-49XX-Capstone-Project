import { routes } from './routes';
import express from 'express';

export const app = express();
app.use(express.json());

// The mobile app calls the relayer directly from the browser/webview, so allow cross-origin requests (same as the socket server)
app.use((req, res, next) => {
	res.header('Access-Control-Allow-Origin', '*');
	res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
	res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
	if (req.method === 'OPTIONS') return res.sendStatus(204);
	next();
});
app.use(routes);
