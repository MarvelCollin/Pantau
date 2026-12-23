import { Component, type ReactNode } from 'react'
import styles from './MapGuard.module.css'

interface Props {
  children: ReactNode
  instead: ReactNode
}

export class Guard extends Component<Props, { broken: boolean }> {
  state = { broken: false }

  static getDerivedStateFromError() {
    return { broken: true }
  }

  render() {
    return this.state.broken ? this.props.instead : this.props.children
  }
}

function Missing({ text }: { text: string }) {
  return (
    <div className={styles.missing} role="alert">
      <p>{text}</p>
      <button type="button" onClick={() => location.reload()}>
        Try again
      </button>
    </div>
  )
}

function MapMissing() {
  return <Missing text="The map cannot be drawn in this browser right now. The news and lists still work." />
}

export function PageMissing() {
  return <Missing text="Something went wrong and the page stopped." />
}

export function MapGuard({ children, data }: { children: ReactNode; data: ReactNode }) {
  const withData = (
    <Guard instead={<MapMissing />}>
      {data}
      <MapMissing />
    </Guard>
  )
  return <Guard instead={withData}>{children}</Guard>
}
