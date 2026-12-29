import { createRoot } from 'react-dom/client'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  GraduationCap,
  Headphones,
  Landmark,
  Library,
  Music2,
  Search,
  Settings,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Award,
  ArrowUpRight,
} from 'lucide-react'
import '@fontsource-variable/dm-sans'
import '@fontsource/cormorant-garamond/latin-500.css'
import '@fontsource/cormorant-garamond/latin-600.css'
import '@fontsource/cormorant-garamond/latin-500-italic.css'
import { pieces, type Piece, type TakeBeat } from './audio'
import {
  applySettings,
  art,
  byId,
  defaults,
  ensemble,
  grade,
  halls,
  lessons,
  read,
  save,
  type Result,
  type Session,
  type Settings as Prefs,
} from './model'
import HeroArt from './HeroArt'
import Performance from './Performance'
import { prepareCapture } from './capture'
import { Difficulty, Halls, Meta, Modal, Preferences, Preview, Wand } from './ui'
import './style.css'
const Tutorial = lazy(() => import('./tutorial/Tutorial'))
const SheetMusic = lazy(() => import('./sheet/SheetMusic'))

const tabs = ['Podium', 'Repertoire', 'Academy', 'Tutorial', 'Progress'] as const
type Tab = (typeof tabs)[number]
const tabIcons = [Wand, Library, GraduationCap, BookOpen, ChartNoAxesCombined]
const beginners = pieces.filter((p) => p.difficulty === 'Beginner')
const library = [...beginners, ...pieces.filter((p) => p.difficulty !== 'Beginner')]

function App() {
  const currentTab = () => tabs.find((t) => location.hash.split('/')[0] === '#' + t.toLowerCase()) ?? tabs[0]
  const [page, setPage] = useState<Tab>(currentTab)
  const [prefs, setPrefs] = useState<Prefs>(() => ({ ...defaults, ...read('settings', {}) }))
  const [saved, setSaved] = useState<string[]>(() => read('saved', []))
  const [history, setHistory] = useState<Result[]>(() => read('history', []))
  const [session, setSession] = useState<Session | null>(null)
  const [dialog, setDialog] = useState<'settings' | 'hall' | Piece | null>(null)
  const [sheet, setSheet] = useState<Piece | null>(null)
  const [featured, setFeatured] = useState(
    () => beginners.find((p) => p.id === read('nextFeature', 'joy')) ?? beginners[0],
  )
  const featureIndex = beginners.indexOf(featured)
  const upcoming = beginners[(featureIndex + 1) % beginners.length]
  useEffect(() => {
    if (page === 'Podium' && !session) save('nextFeature', upcoming.id)
  }, [page, session, upcoming])
  const [sound, setSound] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const [filter, setFilter] = useState('All pieces')
  const [query, setQuery] = useState('')
  const playId = useRef(0)
  const hall = halls[prefs.hall]
  const xp = history.reduce((n, t) => n + t.xp, 0)
  const level = 1 + Math.floor(xp / 400)
  const patch = (changes: Partial<Prefs>) => setPrefs((old) => ({ ...old, ...changes }))
  useEffect(() => {
    applySettings(prefs)
    save('settings', prefs)
  }, [prefs])
  useEffect(() => {
    const hash = () => {
      setPage(currentTab())
      setSession(null)
      close()
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', hash)
    return () => window.removeEventListener('hashchange', hash)
  }, [])
  const navigate = (tab: Tab) => {
    location.hash = tab.toLowerCase()
    window.scrollTo(0, 0)
  }
  const stop = () => {
    playId.current++
    ensemble.stop()
    setSound(null)
  }
  const close = () => {
    stop()
    setSheet(null)
    setDialog(null)
  }
  function viewMusic(piece: Piece) {
    stop()
    setSheet(piece)
  }
  function stepFeature(delta: number) {
    stop()
    setFeatured(beginners[(featureIndex + delta + beginners.length) % beginners.length])
  }
  function launch(next: Session) {
    close()
    // Warm the instrument and recorder on a player action. Browsing the
    // catalogue should not pay for an orchestra, the camera or an audio device.
    void ensemble.preload()
    void ensemble
      .start()
      .then(() => prepareCapture(ensemble.output().context))
      .catch(() => {})
    setSession(next)
    window.scrollTo(0, 0)
  }
  function complete(take: Result) {
    const updated = [take, ...history]
    setHistory(updated)
    save('history', updated)
  }
  const notify = (message: string) => {
    setMsg(message)
    setTimeout(() => setMsg(''), 2900)
  }
  async function preview(piece: Piece, take?: TakeBeat[], key = piece.id, preset = prefs.hall) {
    stop()
    if (sound === key) return
    const id = playId.current
    setSound(key)
    if (prefs.mute || !prefs.volume) patch({ mute: false, volume: prefs.volume || 0.75 })
    try {
      await ensemble.start()
    } catch {
      setSound(null)
      notify('Audio unavailable. Check your browser settings.')
      return
    }
    if (id !== playId.current) return
    applySettings({ ...prefs, hall: preset, mute: false, volume: prefs.volume || 0.75 })
    let next = ensemble.now() + 0.07,
      index = 0
    const end = take?.length ?? piece.beats
    function pump() {
      if (playId.current !== id) return
      while (index < end && next - ensemble.now() < 0.115) {
        const beat = take?.[index]
        const bpm = beat?.bpm ?? piece.bpm
        ensemble.playBeat(piece, index, next, bpm, beat?.dynamics ?? 0.67)
        next += 60 / bpm
        index++
      }
      if (index >= end && ensemble.now() > next + 0.75) {
        stop()
        return
      }
      setTimeout(pump, 45)
    }
    pump()
  }
  function bookmark(id: string) {
    const next = saved.includes(id) ? saved.filter((i) => i !== id) : [...saved, id]
    setSaved(next)
    save('saved', next)
  }
  const open = (piece: Piece) => {
    stop()
    setDialog(piece)
  }
  function Card(p: Piece) {
    const bookmarked = saved.includes(p.id)
    const best = Math.max(0, ...history.filter((t) => t.id === p.id && !t.lesson).map((t) => t.accuracy))
    return (
      <article className="score-card" key={p.id}>
        <button className="cover" onClick={() => open(p)} aria-label={'Open ' + p.title}>
          <img
            src={p.id === 'joy' ? art(p) : '/art/' + p.id + '-card.webp'}
            decoding="async"
            fetchPriority="low"
            alt=""
          />
          <span className="cover-shade" />
          <Difficulty piece={p} />
          <span className="card-title">{p.title}</span>
          <span className="composer">{p.composer}</span>
          {best > 0 && (
            <span className="card-best">
              <Trophy size={13} />
              {best}%
            </span>
          )}
        </button>
        <button
          className={'book icon' + (bookmarked ? ' gold' : '')}
          aria-label={(bookmarked ? 'Unsave ' : 'Save ') + p.title}
          aria-pressed={bookmarked}
          title={bookmarked ? 'Remove from saved' : 'Save piece'}
          onClick={() => bookmark(p.id)}
        >
          <Bookmark size={18} fill={bookmarked ? 'currentColor' : 'none'} />
        </button>
      </article>
    )
  }
  const catalog = library.filter(
    (p) =>
      (filter === 'All pieces' || filter === p.difficulty || (filter === 'Saved' && saved.includes(p.id))) &&
      (p.title + ' ' + p.composer).toLowerCase().includes(query.toLowerCase().trim()),
  )
  const passed = (id: string) => history.some((t) => t.lesson === id && t.accuracy >= 65)
  if (session)
    return (
      <Performance {...{ session, prefs, patch, complete }} exit={() => setSession(null)} change={launch} />
    )

  return (
    <>
      <header>
        <div className="bar wrap">
          <button className="logo" onClick={() => navigate('Podium')}>
            <img src="/baton.svg" alt="" width="42" height="42" />
            <span>
              <em>The</em> Podium
            </span>
          </button>
          <nav aria-label="Main">
            {tabs.map((tab, i) => {
              const Icon = tabIcons[i]
              return (
                <a href={'#' + tab.toLowerCase()} key={tab} aria-current={page === tab ? 'page' : undefined}>
                  <Icon size={18} />
                  {tab === 'Podium' ? 'Conduct' : tab}
                </a>
              )
            })}
          </nav>
          <div className="utilities">
            <button
              className="icon"
              aria-label={prefs.mute ? 'Unmute' : 'Mute'}
              title={prefs.mute ? 'Unmute' : 'Mute'}
              onClick={() => patch({ mute: !prefs.mute, volume: prefs.volume || 0.75 })}
            >
              {prefs.mute || !prefs.volume ? <VolumeX /> : <Volume2 />}
            </button>
            <button
              className="icon"
              aria-label="Settings"
              title="Settings"
              onClick={() => setDialog('settings')}
            >
              <Settings />
            </button>
            <button className="level" title={xp + ' XP · View progress'} onClick={() => navigate('Progress')}>
              <Award size={19} />
              Level {level}
            </button>
          </div>
        </div>
      </header>
      {page === 'Podium' && (
        <main>
          <section className="hero">
            <div className="hero-shade" />
            <div className="wrap hero-inner">
              <div className={'feature feature-' + featured.id}>
                <div className="eyebrow featured">
                  <span className="diamond" />
                  Featured piece
                  <div className="feature-steps">
                    <button aria-label="Previous beginner piece" onClick={() => stepFeature(-1)}>
                      <ChevronLeft size={16} />
                    </button>
                    <span>
                      {featureIndex + 1} / {beginners.length}
                    </span>
                    <button aria-label="Next beginner piece" onClick={() => stepFeature(1)}>
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
                <h1 key={featured.id}>
                  {featured.id === 'joy' ? (
                    <>
                      Ode <em>to</em> Joy
                    </>
                  ) : featured.id === 'minuet' ? (
                    <>
                      Minuet <em>in</em> G
                    </>
                  ) : featured.id === 'twinkle' ? (
                    <>
                      Twinkle, <em>Twinkle</em>
                    </>
                  ) : (
                    featured.title
                  )}
                </h1>
                <p>
                  {featured.composer}
                  <span className="sep">·</span>
                  {featured.movement.split(' · ')[0]}
                </p>
                <Meta piece={featured} />
                <div className="actions">
                  <button className="primary" onClick={() => launch({ piece: featured })}>
                    <Wand size={22} />
                    Start conducting
                  </button>
                  <Preview active={sound === featured.id} onClick={() => preview(featured)} />
                  <button
                    className="link feature-sheet"
                    aria-label="Sheet music"
                    title="Sheet music"
                    onClick={() => viewMusic(featured)}
                  >
                    <BookOpen size={18} />
                    <span>Sheet music</span>
                  </button>
                </div>
              </div>
              <button
                className="hall"
                aria-label={'Change orchestra, ' + hall.name}
                onClick={() => setDialog('hall')}
              >
                <Landmark />
                {hall.name}
                <ChevronDown size={16} />
              </button>
            </div>
            <HeroArt
              obscured={!!dialog || !!sheet}
              advance={() => {
                if (!sound && !document.activeElement?.closest('.feature')) setFeatured(upcoming)
              }}
            />
          </section>
          <section className="wrap shelf">
            <div className="section-head">
              <h2>Explore repertoire</h2>
              <button
                className="link"
                onClick={() => {
                  setFilter('All pieces')
                  setQuery('')
                  navigate('Repertoire')
                }}
              >
                View all <ArrowRight size={17} />
              </button>
            </div>
            <div className="card-grid">
              {['night', 'spring', 'danube', 'mountain'].map((id) => Card(byId(id)))}
            </div>
          </section>
          <section className="wrap start-learning">
            <GraduationCap size={30} />
            <div>
              <h3>Conducting Academy</h3>
              <small>Practice your first downbeat, learn patterns and control dynamics.</small>
            </div>
            <button className="link" onClick={() => navigate('Academy')}>
              Explore lessons <ArrowRight size={17} />
            </button>
          </section>
        </main>
      )}
      {page === 'Repertoire' && (
        <main className="wrap inner-page">
          <span className="eyebrow">Music library</span>
          <div className="section-head library-title">
            <h1>Repertoire</h1>
            <label className="search">
              <Search size={18} />
              <input
                type="search"
                placeholder="Search pieces or composers"
                aria-label="Search repertoire"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </div>
          <div className="filters">
            {['All pieces', 'Beginner', 'Intermediate', 'Advanced', 'Saved'].map((f) => (
              <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
                {f === 'Saved' && <Bookmark size={15} />}
                {f}
              </button>
            ))}
          </div>
          <div className="card-grid">{catalog.map(Card)}</div>
          {!catalog.length && (
            <div className="empty">
              <Music2 />
              {filter === 'Saved' && !saved.length
                ? 'Bookmark a piece to save it here.'
                : 'No matching music.'}
              <button
                className="link"
                onClick={() => {
                  setFilter('All pieces')
                  setQuery('')
                }}
              >
                Show all pieces
              </button>
            </div>
          )}
        </main>
      )}
      {page === 'Tutorial' && (
        <main className="wrap tutorial-page">
          <Suspense fallback={<div className="loading">Preparing the tutorial…</div>}>
            <Tutorial
              muted={prefs.mute || !prefs.volume}
              unmute={() => patch({ mute: false, volume: prefs.volume || 0.75 })}
              startLesson={() => launch({ piece: byId(lessons[0].piece), lesson: lessons[0] })}
            />
          </Suspense>
        </main>
      )}
      {page === 'Academy' && (
        <main className="wrap inner-page">
          <span className="eyebrow">Conducting essentials</span>
          <h1>Academy</h1>
          <p>Practice with short, guided excerpts. Earn 65% accuracy to pass each lesson.</p>
          <button className="academy-tutorial" onClick={() => navigate('Tutorial')}>
            <BookOpen size={25} />
            <span>
              <strong>New to conducting?</strong>
              <small>Try the controls, set up your webcam and see how scoring works.</small>
            </span>
            <span>
              Open tutorial <ArrowRight size={16} />
            </span>
          </button>
          <div className="lessons">
            {lessons.map((l, i) => (
              <button
                className="lesson"
                key={l.id}
                onClick={() => launch({ piece: byId(l.piece), lesson: l })}
              >
                <img src={art(byId(l.piece))} alt="" />
                <span className="lesson-copy">
                  <span className="eyebrow">
                    Lesson 0{i + 1} {passed(l.id) && <CircleCheck size={16} />}
                  </span>
                  <strong>{l.title}</strong>
                  <small>{l.goal}</small>
                </span>
                <span className="lesson-meter">
                  {l.beats} beats · {l.bpm} BPM
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </main>
      )}
      {page === 'Progress' && (
        <main className="wrap inner-page">
          <span className="eyebrow">Your conducting journal</span>
          <h1>Progress</h1>
          <div className="stats">
            <div>
              <small>Level {level}</small>
              <h2>{xp} XP</h2>
              <progress value={xp % 400} max={400} aria-label="Level progress" />
              <small>
                {400 - (xp % 400)} XP to level {level + 1}
              </small>
            </div>
            <div>
              <small>Performances</small>
              <h2>{history.filter((t) => !t.lesson).length}</h2>
            </div>
            <div>
              <small>Lessons passed</small>
              <h2>
                {lessons.filter((l) => passed(l.id)).length} / {lessons.length}
              </h2>
            </div>
            <div>
              <small>Best streak</small>
              <h2>{Math.max(0, ...history.map((t) => t.streak))}</h2>
            </div>
          </div>
          <h2>Recent sessions</h2>
          {!history.length ? (
            <div className="empty">
              <Trophy />
              Finish a lesson or performance to save your first score here.
              <button className="primary" onClick={() => navigate('Academy')}>
                Start learning <ArrowRight size={16} />
              </button>
            </div>
          ) : (
            <div className="recent">
              {history.slice(0, 20).map((t) => (
                <div key={t.date}>
                  <span className="grade">{grade(t.accuracy)}</span>
                  <span>
                    <b>{lessons.find((l) => l.id === t.lesson)?.title ?? byId(t.id).title}</b>
                    <small>
                      {new Date(t.date).toLocaleDateString()} · {halls[t.hall].name}
                    </small>
                  </span>
                  <span>
                    {t.accuracy}%<small>Accuracy</small>
                  </span>
                  <span>
                    +{t.xp} XP<small>{t.streak} streak</small>
                  </span>
                  <button
                    className="icon"
                    title="Listen to take"
                    aria-label="Listen to take"
                    onClick={() => preview(byId(t.id), t.take, String(t.date), t.hall)}
                  >
                    {sound === String(t.date) ? <X /> : <Headphones />}
                  </button>
                  <button
                    aria-label="Try again"
                    title="Try again"
                    className="icon"
                    onClick={() =>
                      launch({ piece: byId(t.id), lesson: lessons.find((l) => l.id === t.lesson) })
                    }
                  >
                    <ArrowUpRight />
                  </button>
                </div>
              ))}
            </div>
          )}
          <small>Progress and saved pieces stay in this browser.</small>
        </main>
      )}
      {sheet && (
        <Suspense fallback={null}>
          <SheetMusic
            piece={sheet}
            prefs={prefs}
            patch={patch}
            close={() => setSheet(null)}
            conduct={() => {
              patch({ follow: true })
              launch({ piece: sheet })
            }}
          />
        </Suspense>
      )}
      {dialog && !sheet && (
        <Modal label={typeof dialog === 'string' ? dialog : dialog.title} close={close}>
          {dialog === 'settings' ? (
            <>
              <span className="eyebrow">Preferences</span>
              <h2>Settings</h2>
              <Preferences {...{ prefs, patch }} />
            </>
          ) : dialog === 'hall' ? (
            <Halls
              hall={prefs.hall}
              choose={(hall) => {
                patch({ hall })
                close()
              }}
            />
          ) : (
            <>
              <img className="modal-image" src={art(dialog)} alt="" />
              <span className="eyebrow">{dialog.composer}</span>
              <h2>{dialog.title}</h2>
              <p>
                {dialog.movement} · {dialog.key} · {dialog.meter}/4
              </p>
              <Meta piece={dialog} />
              <button className="link open-sheet" onClick={() => viewMusic(dialog)}>
                <BookOpen size={17} /> Sheet music
                <ChevronRight size={16} />
              </button>
              <div className="actions">
                <button className="primary" onClick={() => launch({ piece: dialog })}>
                  <Wand />
                  Conduct
                </button>
                <Preview active={sound === dialog.id} onClick={() => preview(dialog)} />
              </div>
            </>
          )}
        </Modal>
      )}
      {msg && (
        <div className="toast" role="alert">
          {msg}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
