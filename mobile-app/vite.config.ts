/// <reference types="vitest" />

import legacy from '@vitejs/plugin-legacy'
import vue from '@vitejs/plugin-vue'
import path from 'path'
import { defineConfig } from 'vitest/config'

// https://vitejs.dev/config/
export default defineConfig({
	plugins: [
		vue(),
		legacy()
	],
	resolve: {
		alias: {
		'@': path.resolve(import.meta.dirname, './src'),
		},
	},
	test: {
		globals: true,
		environment: 'jsdom'
	},
	server: {
		host: true,
		port: 5173,
		proxy: {
			'/api': {
				target: 'http://admin-dash:8000',
			changeOrigin: true,
		},
	},
},
})
