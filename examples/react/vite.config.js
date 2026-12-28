import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { chat } from '../shared/chat.mjs'

// The address for the chat. In your app this is your own server
const api = { name: 'chat', configureServer: (s) => void s.middlewares.use('/api/chat', chat), configurePreviewServer: (s) => void s.middlewares.use('/api/chat', chat) }

export default defineConfig({ plugins: [react(), api] })
