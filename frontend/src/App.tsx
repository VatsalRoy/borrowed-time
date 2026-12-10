import Footer from './components/Footer'
import Nav from './components/Nav'
import { PageBackdrop } from './components/ui'
import { useRoute, type Route } from './lib/router'
import Control from './pages/Control'
import Home from './pages/Home'
import Learn from './pages/Learn'
import Money from './pages/Money'
import Proof from './pages/Proof'

const PAGES: Record<Route, () => React.JSX.Element> = { home: Home, control: Control, money: Money, trust: Proof, learn: Learn }

export default function App() {
  const route = useRoute()
  const Screen = PAGES[route]

  return (
    <>
      {/* the hash is used for routing, so the skip link moves focus itself instead of changing the address */}
      <a href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus() }} className="sr-only focus:not-sr-only">Skip to content</a>
      <Nav route={route} />

      {route !== 'home' && <PageBackdrop key={route} />}

      <main id="main" tabIndex={-1} className="relative z-10 overflow-x-clip">
        <Screen />
      </main>

      <Footer ownBackground={route === 'home'} />
    </>
  )
}