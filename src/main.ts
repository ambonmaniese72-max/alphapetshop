import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import router from './router'
import { initGlobalCacheGuard } from './lib/globalCache'

initGlobalCacheGuard()

createApp(App).use(router).mount('#app')