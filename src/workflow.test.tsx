import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import App from './App'
import { StudentWorkflowProvider } from './state/studentWorkflow'

function renderApp(path: string) {
  return render(
    <StudentWorkflowProvider>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </StudentWorkflowProvider>,
  )
}

async function searchNorthAtTwo() {
  const user = userEvent.setup()
  renderApp('/spaces')
  await user.selectOptions(screen.getByLabelText('Building'), 'North Building')
  await user.selectOptions(screen.getByLabelText('Day'), 'monday')
  fireEvent.change(screen.getByLabelText('Time'), { target: { value: '14:00' } })
  await user.click(screen.getByRole('button', { name: 'Find Available Spaces' }))
  return user
}

describe('student workflow', () => {
  it('keeps invalid search errors and does not show rooms', async () => {
    const user = userEvent.setup()
    renderApp('/spaces')

    await user.click(screen.getByRole('button', { name: 'Find Available Spaces' }))

    expect(screen.getByText('Please select a building.')).toBeInTheDocument()
    expect(screen.getByText('Please select a day.')).toBeInTheDocument()
    expect(screen.getByText('Please choose a time.')).toBeInTheDocument()
    expect(screen.queryByText(/N-201/)).not.toBeInTheDocument()
  })

  it('clears the previous results when the building changes, then opens the matching room', async () => {
    const user = await searchNorthAtTwo()

    expect(screen.getByRole('link', { name: /N-201/ })).toBeInTheDocument()
    expect(screen.getByText('Available for 1 hour 30 minutes')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Building'), 'West Building')
    expect(screen.queryByText('Available for 1 hour 30 minutes')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Floor')).toHaveValue('')

    await user.selectOptions(screen.getByLabelText('Building'), 'North Building')
    await user.selectOptions(screen.getByLabelText('Floor'), '2')
    await user.click(screen.getByRole('button', { name: 'Find Available Spaces' }))

    expect(screen.getByRole('link', { name: /N-201/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /N-205/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: /N-201/ }))
    expect(screen.getByRole('heading', { name: 'North Building — N-201' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Availability' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Back to results' }))
    expect(screen.getByLabelText('Building')).toHaveValue('North Building')
    expect(screen.getByLabelText('Floor')).toHaveValue('2')
    expect(screen.getByText('Available for 1 hour 30 minutes')).toBeInTheDocument()
  })

  it('adds a favorite from results and removes it from the saved page', async () => {
    const user = await searchNorthAtTwo()

    await user.click(screen.getByRole('button', { name: 'Save room N-201' }))
    await user.click(screen.getByRole('button', { name: 'Remove room N-201 from saved spaces' }))
    expect(screen.getByRole('button', { name: 'Save room N-201' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )

    await user.click(screen.getByRole('button', { name: 'Save room N-201' }))
    await user.click(screen.getByRole('link', { name: 'Saved spaces' }))
    expect(screen.getByRole('link', { name: /N-201/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove room N-201 from saved spaces' }))
    expect(screen.getByRole('heading', { name: 'No saved spaces yet.' })).toBeInTheDocument()
  })

  it('shows login and sign-up validation without claiming an account exists', async () => {
    const user = userEvent.setup()
    renderApp('/login')

    await user.click(screen.getByRole('button', { name: 'Log In' }))
    expect(screen.getByText('Enter your email address.')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Email'), 'student@example.com')
    await user.type(screen.getByLabelText('Password'), 'secret')
    await user.click(screen.getByRole('button', { name: 'Log In' }))
    expect(screen.getByRole('status')).toHaveTextContent('authentication is not connected')

    await user.click(screen.getByRole('link', { name: 'Sign up' }))
    await user.type(screen.getByLabelText('Email'), 'student@example.com')
    await user.type(screen.getByLabelText('Password'), 'Secret123')
    await user.type(screen.getByLabelText('Confirm password'), 'Secret124')
    await user.click(screen.getByRole('button', { name: 'Create Account' }))
    expect(screen.getByText('Use your Hunter student email address.')).toBeInTheDocument()
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument()
  })
})
