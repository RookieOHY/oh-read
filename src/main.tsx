import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { applyUiStyle, loadPixelPalette, loadUiStyle } from './core/uiStyle'
import './styles.css'
import './pixel.css'

// 首屏渲染前就确定界面风格，避免先闪一下经典样式
applyUiStyle(loadUiStyle(), loadPixelPalette())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
