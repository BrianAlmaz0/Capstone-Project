import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './state/auth'
import { StudentWorkflowProvider } from './state/studentWorkflow'
import './styles/global.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <StudentWorkflowProvider>
          <App />
        </StudentWorkflowProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)