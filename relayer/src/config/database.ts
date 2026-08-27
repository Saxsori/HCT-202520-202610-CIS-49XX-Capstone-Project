import Database from 'better-sqlite3';

const DB_PATH = process.env.DB_PATH || '/app/db/households.db';

let dbInstance: Database.Database | null = null;

export function getDb(): Database.Database {
	if (!dbInstance) {
		dbInstance = new Database(DB_PATH, { 
			verbose: process.env.NODE_ENV === 'development' ? console.log : undefined,
		});


		dbInstance.pragma('journal_mode = WAL');
		dbInstance.pragma('busy_timeout = 30000');
		dbInstance.pragma('foreign_keys = ON');

		console.log(`✅ SQLite connected to ${DB_PATH}`);
	}
	return dbInstance;
}
