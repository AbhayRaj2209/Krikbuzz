import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { User } from '../shared/cricket'
import { api } from './live'

export function Modal({ children, close, title }: { children: ReactNode; close: () => void; title: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="modal">
        <button className="close" onClick={close} aria-label="Close">
          <X size={20} />
        </button>
        {children}
      </div>
    </dialog>
  )
}
export function Auth({ signup, done }: { signup: boolean; done: (user: User) => void }) {
  const [join, setJoin] = useState(signup)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        try {
          const body = Object.fromEntries(new FormData(e.currentTarget))
          const result = await api('/api/auth/' + (join ? 'signup' : 'login'), body)
          localStorage.setItem('token', result.token)
          done(result.user)
        } catch (e) {
          setError((e as Error).message)
        } finally {
          setBusy(false)
        }
      }}
    >
      <h2>{join ? 'Join Krikbuzz' : 'Log in to Krikbuzz'}</h2>
      <p>Chat with fans and predict the next over.</p>
      {join && (
        <label>
          Name
          <input name="name" autoComplete="name" maxLength={40} required />
        </label>
      )}
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          minLength={6}
          maxLength={128}
          autoComplete={join ? 'new-password' : 'current-password'}
          placeholder="At least 6 characters"
          required
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy}>
        {busy ? 'Please wait…' : join ? 'Create account' : 'Log in'}
      </button>
      <button
        className="more"
        type="button"
        onClick={() => {
          setJoin(!join)
          setError('')
        }}
      >
        {join ? 'Already a fan? Log in' : 'New here? Sign up'}
      </button>
    </form>
  )
}
