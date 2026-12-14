import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, type InitialEntry } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import { AuthProvider } from '../state/auth'
import { StudentWorkflowProvider } from '../state/studentWorkflow'

const EMAIL = 'ada@myhunter.cuny.edu'
const USER = { _id: '6650f1c2a1b2c3d4e5f60718', name: 'Ada Lovelace', email: EMAIL }
const TOKEN = 'test-token'

type Reply = { status?: number; body?: unknown } | 'network-error'

// Replaces fetch with a fake backend. `routes` maps "METHOD /path" to the reply to give;
// any request that isn't listed fails the test. Returns the requests that were made.
function fakeBackend(routes: Record<string, Reply>) {
  const calls: { key: string; body: unknown }[] = []

  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${path}`
      calls.push({ key, body: init?.body ? JSON.parse(init.body as string) : undefined })

      const reply = routes[key]
      if (!reply) throw new Error(`Unexpected request: ${key}`)
      if (reply === 'network-error') throw new TypeError('Failed to fetch')
      return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status ?? 200 })
    }),
  )

  return calls
}

function renderApp(entry: InitialEntry) {
  return render(
    <AuthProvider>
      <StudentWorkflowProvider>
        <MemoryRouter initialEntries={[entry]}>
          <App />
        </MemoryRouter>
      </StudentWorkflowProvider>
    </AuthProvider>,
  )
}

function verifyPage(state: Record<string, unknown> = { email: EMAIL }) {
  return { pathname: '/verify-email', state }
}

async function fillSignUp(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Name'), '  Ada Lovelace ')
  await user.type(screen.getByLabelText('Email'), EMAIL)
  await user.type(screen.getByLabelText('Password'), 'Secret123')
  await user.type(screen.getByLabelText('Confirm password'), 'Secret123')
  await user.click(screen.getByRole('button', { name: 'Create Account' }))
}

describe('sign up', () => {
  it('shows the form errors without calling the backend', async () => {
    const calls = fakeBackend({})
    const user = userEvent.setup()
    renderApp('/signup')

    await user.type(screen.getByLabelText('Email'), 'student@example.com')
    await user.type(screen.getByLabelText('Password'), 'Secret123')
    await user.type(screen.getByLabelText('Confirm password'), 'Secret124')
    await user.click(screen.getByRole('button', { name: 'Create Account' }))

    expect(screen.getByText('Enter your name.')).toBeInTheDocument()
    expect(screen.getByText(/Use your Hunter email/)).toBeInTheDocument()
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument()
    expect(calls).toHaveLength(0)
  })

  it('creates the account and goes to the verification page', async () => {
    const calls = fakeBackend({
      'POST /api/auth/signup': { status: 201, body: { message: 'ok', email: EMAIL, emailSent: true } },
    })
    const user = userEvent.setup()
    renderApp('/signup')

    await fillSignUp(user)

    expect(await screen.findByRole('heading', { name: 'Verify your email' })).toBeInTheDocument()
    expect(screen.getByText(EMAIL)).toBeInTheDocument()
    // The name is trimmed, and the code was just sent, so the resend button is counting down
    expect(calls).toEqual([
      {
        key: 'POST /api/auth/signup',
        body: { name: 'Ada Lovelace', email: EMAIL, password: 'Secret123' },
      },
    ])
    expect(screen.getByRole('button', { name: 'Resend code in 60s' })).toBeDisabled()
  })

  it('verifies with the sign-up password, without asking for it again', async () => {
    const calls = fakeBackend({
      'POST /api/auth/signup': { status: 201, body: { message: 'ok', email: EMAIL, emailSent: true } },
      'POST /api/auth/verify-email': { body: { user: USER, token: TOKEN } },
    })
    const user = userEvent.setup()
    renderApp('/signup')

    await fillSignUp(user)
    await screen.findByRole('heading', { name: 'Verify your email' })
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Verification code'), '123456')
    await user.click(screen.getByRole('button', { name: 'Verify Email' }))

    expect(await screen.findByRole('button', { name: 'Log out' })).toBeInTheDocument()
    expect(calls[1]).toEqual({
      key: 'POST /api/auth/verify-email',
      body: { email: EMAIL, code: '123456', password: 'Secret123' },
    })
  })

  it('says so when the account exists but the email could not be sent', async () => {
    fakeBackend({
      'POST /api/auth/signup': { status: 201, body: { message: 'ok', email: EMAIL, emailSent: false } },
    })
    const user = userEvent.setup()
    renderApp('/signup')

    await fillSignUp(user)

    expect(await screen.findByRole('alert')).toHaveTextContent("couldn't send the email")
    expect(screen.getByRole('button', { name: 'Resend code' })).toBeEnabled()
  })

  it('offers to log in or verify when the email is already registered', async () => {
    fakeBackend({
      'POST /api/auth/signup': { status: 409, body: { error: 'A user with that email already exists.' } },
    })
    const user = userEvent.setup()
    renderApp('/signup')

    await fillSignUp(user)

    const message = await screen.findByRole('alert')
    expect(message).toHaveTextContent('An account with this email already exists.')
    expect(within(message).getByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(within(message).getByRole('link', { name: 'verify your email' })).toBeInTheDocument()
  })

  it('only offers to log in when the registered email is already verified', async () => {
    fakeBackend({
      'POST /api/auth/signup': {
        status: 409,
        body: { error: 'A user with that email already exists. Log in instead.', alreadyVerified: true },
      },
    })
    const user = userEvent.setup()
    renderApp('/signup')

    await fillSignUp(user)

    const message = await screen.findByRole('alert')
    expect(message).toHaveTextContent('An account with this email already exists.')
    expect(within(message).getByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(within(message).queryByRole('link', { name: 'verify your email' })).not.toBeInTheDocument()
  })

  it('shows a message when the server cannot be reached', async () => {
    fakeBackend({ 'POST /api/auth/signup': 'network-error' })
    const user = userEvent.setup()
    renderApp('/signup')

    await fillSignUp(user)

    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the server")
    expect(screen.getByRole('button', { name: 'Create Account' })).toBeEnabled()
  })
})

describe('email verification', () => {
  async function enterCode(user: ReturnType<typeof userEvent.setup>, code: string) {
    await user.type(screen.getByLabelText('Verification code'), code)
    await user.click(screen.getByRole('button', { name: 'Verify Email' }))
  }

  // Opening the verify page directly (as after a refresh), it doesn't know the password and asks
  async function choosePassword(
    user: ReturnType<typeof userEvent.setup>,
    password = 'Chosen123',
    confirmation = password,
  ) {
    await user.type(screen.getByLabelText('Password'), password)
    await user.type(screen.getByLabelText('Confirm password'), confirmation)
  }

  it('logs the student in with the right code and the password they choose', async () => {
    const calls = fakeBackend({
      'POST /api/auth/verify-email': { body: { user: USER, token: TOKEN } },
    })
    const user = userEvent.setup()
    renderApp(verifyPage({ email: EMAIL, codeJustRequested: true }))

    await choosePassword(user)
    await enterCode(user, '123456')

    expect(await screen.findByRole('button', { name: 'Log out' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Find a Study Space' })).toBeInTheDocument()
    expect(calls[0]).toEqual({
      key: 'POST /api/auth/verify-email',
      body: { email: EMAIL, code: '123456', password: 'Chosen123' },
    })
    expect(localStorage.getItem('auth_token')).toBe(TOKEN)
  })

  it('checks the chosen password before calling the backend', async () => {
    const calls = fakeBackend({})
    const user = userEvent.setup()
    renderApp(verifyPage())

    await choosePassword(user, 'Chosen123', 'Chosen124')
    await enterCode(user, '123456')

    expect(screen.getByRole('alert')).toHaveTextContent('Passwords do not match.')
    expect(calls).toHaveLength(0)
  })

  it('shows the backend message for a wrong code and stays on the page', async () => {
    fakeBackend({
      'POST /api/auth/verify-email': {
        status: 400,
        body: { error: 'Invalid or expired code. Request a new one.' },
      },
    })
    const user = userEvent.setup()
    renderApp(verifyPage())

    await choosePassword(user)
    await enterCode(user, '000000')

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid or expired code')
    expect(screen.getByRole('heading', { name: 'Verify your email' })).toBeInTheDocument()
    expect(localStorage.getItem('auth_token')).toBeNull()
  })

  it('does not call the backend for a code that is not six digits', async () => {
    const calls = fakeBackend({})
    const user = userEvent.setup()
    renderApp(verifyPage())

    await choosePassword(user)
    await enterCode(user, '123')

    expect(screen.getByRole('alert')).toHaveTextContent('Enter exactly six digits.')
    expect(calls).toHaveLength(0)
  })

  it('requests a new code and starts the one-minute wait', async () => {
    const calls = fakeBackend({
      'POST /api/auth/resend-code': { body: { message: 'A new code has been sent.' } },
    })
    const user = userEvent.setup()
    renderApp(verifyPage())

    await user.click(screen.getByRole('button', { name: 'Resend code' }))

    expect(await screen.findByRole('status')).toHaveTextContent('A new code has been sent.')
    expect(screen.getByRole('button', { name: 'Resend code in 60s' })).toBeDisabled()
    expect(calls).toEqual([{ key: 'POST /api/auth/resend-code', body: { email: EMAIL } }])
  })

  it('sends a logged-in student to the spaces page instead', async () => {
    localStorage.setItem('auth_token', TOKEN)
    fakeBackend({ 'GET /api/auth/me': { body: USER } })
    renderApp(verifyPage())

    expect(await screen.findByRole('heading', { name: 'Find a Study Space' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Verify your email' })).not.toBeInTheDocument()
  })

  it('tells a verified student to log in when they ask for a new code', async () => {
    fakeBackend({
      'POST /api/auth/resend-code': {
        status: 400,
        body: { error: 'This email is already verified. Log in instead.', alreadyVerified: true },
      },
    })
    const user = userEvent.setup()
    renderApp(verifyPage())

    await user.click(screen.getByRole('button', { name: 'Resend code' }))

    expect(await screen.findByRole('heading', { name: 'Already verified' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(`${EMAIL} is already verified`)
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
    expect(screen.queryByRole('button', { name: /Resend code/ })).not.toBeInTheDocument()
    expect(sessionStorage.getItem('verify_email')).toBeNull()
  })

  it('tells a verified student to log in when they submit a code', async () => {
    fakeBackend({
      'POST /api/auth/verify-email': {
        status: 400,
        body: { error: 'This email is already verified. Log in instead.', alreadyVerified: true },
      },
    })
    const user = userEvent.setup()
    renderApp(verifyPage())

    await choosePassword(user)
    await enterCode(user, '123456')

    expect(await screen.findByRole('heading', { name: 'Already verified' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Verify Email' })).not.toBeInTheDocument()
  })

  it('shows the backend message when a new code is requested too soon', async () => {
    fakeBackend({
      'POST /api/auth/resend-code': {
        status: 429,
        body: { error: 'Wait 40 seconds before requesting another code.' },
      },
    })
    const user = userEvent.setup()
    renderApp(verifyPage())

    await user.click(screen.getByRole('button', { name: 'Resend code' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Wait 40 seconds')
    expect(screen.getByRole('button', { name: 'Resend code' })).toBeEnabled()
  })

  it('remembers the email when the page is refreshed', () => {
    renderApp(verifyPage())
    expect(screen.getByText(EMAIL)).toBeInTheDocument()

    // A refresh keeps sessionStorage but loses the navigation state
    cleanup()
    renderApp('/verify-email')
    expect(screen.getByText(EMAIL)).toBeInTheDocument()
  })

  it('asks the student to start over when no email is known', () => {
    renderApp('/verify-email')

    expect(screen.getByText(/don't know which email/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Verify Email' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Resend code' })).toBeDisabled()
  })
})

describe('log in', () => {
  async function logIn(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText('Email'), 'Ada@MyHunter.CUNY.edu')
    await user.type(screen.getByLabelText('Password'), 'Secret123')
    await user.click(screen.getByRole('button', { name: 'Log In' }))
  }

  it('shows the form errors without calling the backend', async () => {
    const calls = fakeBackend({})
    const user = userEvent.setup()
    renderApp('/login')

    await user.click(screen.getByRole('button', { name: 'Log In' }))

    expect(screen.getByText('Enter your email address.')).toBeInTheDocument()
    expect(screen.getByText('Enter your password.')).toBeInTheDocument()
    expect(calls).toHaveLength(0)
  })

  it('logs in, saves the login, and opens the app', async () => {
    const calls = fakeBackend({ 'POST /api/auth/login': { body: { user: USER, token: TOKEN } } })
    const user = userEvent.setup()
    renderApp('/login')

    await logIn(user)

    expect(await screen.findByRole('button', { name: 'Log out' })).toBeInTheDocument()
    // Only the domain is lowercased on the frontend; the backend lowercases the rest
    expect(calls[0].body).toEqual({ email: 'Ada@myhunter.cuny.edu', password: 'Secret123' })
    expect(localStorage.getItem('auth_token')).toBe(TOKEN)
  })

  it('shows the backend message for a wrong email or password', async () => {
    fakeBackend({
      'POST /api/auth/login': { status: 401, body: { error: 'Invalid email or password' } },
    })
    const user = userEvent.setup()
    renderApp('/login')

    await logIn(user)

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password')
    expect(localStorage.getItem('auth_token')).toBeNull()
    expect(screen.getByRole('button', { name: 'Log In' })).toBeEnabled()
  })

  it('sends a student whose email is not verified to the verification page', async () => {
    const calls = fakeBackend({
      'POST /api/auth/login': {
        status: 403,
        body: { error: 'Email not verified.', needsVerification: true, email: EMAIL },
      },
      'POST /api/auth/verify-email': { body: { user: USER, token: TOKEN } },
    })
    const user = userEvent.setup()
    renderApp('/login')

    await logIn(user)

    expect(await screen.findByRole('heading', { name: 'Verify your email' })).toBeInTheDocument()
    expect(screen.getByText(EMAIL)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resend code' })).toBeEnabled()

    // The login password is reused, so verifying asks only for the code
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Verification code'), '123456')
    await user.click(screen.getByRole('button', { name: 'Verify Email' }))
    expect(await screen.findByRole('button', { name: 'Log out' })).toBeInTheDocument()
    expect(calls[1].body).toEqual({ email: EMAIL, code: '123456', password: 'Secret123' })
  })
})

describe('staying logged in', () => {
  it('redirects visitors without an account away from spaces', async () => {
    fakeBackend({})
    renderApp('/spaces')

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })

  it('restores the student after a refresh', async () => {
    localStorage.setItem('auth_token', TOKEN)
    fakeBackend({ 'GET /api/auth/me': { body: USER } })
    renderApp('/spaces')

    expect(await screen.findByRole('button', { name: 'Log out' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()
  })

  it('forgets a token the backend no longer accepts', async () => {
    localStorage.setItem('auth_token', TOKEN)
    fakeBackend({
      'GET /api/auth/me': { status: 401, body: { error: 'Invalid or expired token' } },
    })
    renderApp('/spaces')

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(localStorage.getItem('auth_token')).toBeNull()
  })

  it('keeps the token when the server cannot be reached', async () => {
    localStorage.setItem('auth_token', TOKEN)
    fakeBackend({ 'GET /api/auth/me': 'network-error' })
    renderApp('/spaces')

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(localStorage.getItem('auth_token')).toBe(TOKEN)
  })

  it('logs out and forgets the token', async () => {
    localStorage.setItem('auth_token', TOKEN)
    fakeBackend({ 'GET /api/auth/me': { body: USER } })
    const user = userEvent.setup()
    renderApp('/spaces')

    await user.click(await screen.findByRole('button', { name: 'Log out' }))

    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(localStorage.getItem('auth_token')).toBeNull()
  })
})

describe('forgot password', () => {
  it('starts from the login page with the typed email, then resets and logs in', async () => {
    const calls = fakeBackend({
      'POST /api/auth/forgot-password': { body: { message: 'If an account uses that email, a code has been sent.' } },
      'POST /api/auth/reset-password': { body: { user: USER, token: TOKEN } },
    })
    const user = userEvent.setup()
    renderApp('/login')

    await user.type(screen.getByLabelText('Email'), EMAIL)
    await user.click(screen.getByRole('link', { name: 'Forgot password?' }))
    expect(screen.getByLabelText('Email')).toHaveValue(EMAIL)
    await user.click(screen.getByRole('button', { name: 'Send code' }))

    expect(await screen.findByRole('status')).toHaveTextContent('a code has been sent')
    expect(screen.getByRole('button', { name: 'Resend code in 60s' })).toBeDisabled()
    await user.type(screen.getByLabelText('Reset code'), '123456')
    await user.type(screen.getByLabelText('Password'), 'NewSecret1')
    await user.type(screen.getByLabelText('Confirm password'), 'NewSecret1')
    await user.click(screen.getByRole('button', { name: 'Set new password' }))

    expect(await screen.findByRole('button', { name: 'Log out' })).toBeInTheDocument()
    // Later calls are the search page loading
    expect(calls.slice(0, 2)).toEqual([
      { key: 'POST /api/auth/forgot-password', body: { email: EMAIL } },
      {
        key: 'POST /api/auth/reset-password',
        body: { email: EMAIL, code: '123456', password: 'NewSecret1' },
      },
    ])
  })

  it('shows the backend error for a wrong code and stays on the page', async () => {
    fakeBackend({
      'POST /api/auth/forgot-password': { body: { message: 'sent' } },
      'POST /api/auth/reset-password': {
        status: 400,
        body: { error: 'Invalid or expired code. Request a new one.' },
      },
    })
    const user = userEvent.setup()
    renderApp('/forgot-password')

    await user.type(screen.getByLabelText('Email'), EMAIL)
    await user.click(screen.getByRole('button', { name: 'Send code' }))
    await user.type(await screen.findByLabelText('Reset code'), '000000')
    await user.type(screen.getByLabelText('Password'), 'NewSecret1')
    await user.type(screen.getByLabelText('Confirm password'), 'NewSecret1')
    await user.click(screen.getByRole('button', { name: 'Set new password' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid or expired code')
    expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeInTheDocument()
  })
})
