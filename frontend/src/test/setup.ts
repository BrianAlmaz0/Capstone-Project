import { cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, vi } from 'vitest'

afterEach(() => {
  cleanup()
  // Tests that fake the backend replace fetch; restore it, and forget any saved login or email
  vi.unstubAllGlobals()
  localStorage.clear()
  sessionStorage.clear()
})
