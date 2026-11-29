import { applyUpdate, type SnapshotUpdate } from '../updates.ts'
import { normalizeHandle, validHandle } from '../handle.ts'
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity, ArrowDownToLine, ArrowRight, ChartNoAxesCombined,
  ChevronRight, CircleHelp, Ellipsis, ExternalLink, Gift, Heart, MessageCircle, Pause, Play,
  Radio, Search, Share2, ShieldCheck, Sparkles, Swords, Trash2, UserPlus,
  Users, X,
} from 'lucide-react'
import { io } from 'socket.io-client'
import { LazyMotion, domAnimation, useReducedMotion } from 'motion/react'
import * as m from 'motion/react-m'
import type { Snapshot } from '../protocol.ts'
import Ambient from './Ambient.tsx'
import './style.css'
import './panel.css'

const AudienceChart = lazy(() => import('./AudienceChart.tsx'))

const numberFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const clockFormat = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short' })
const formatNumber = (value: number | null | undefined) => value == null ? '—' : numberFormat.format(value)
const formatClock = (value: number) => clockFormat.format(new Date(value))

type Tab = 'overview' | 'chat' | 'session' | 'events'


function PanelHeading({ icon, title, action }: { icon: ReactNode, title: string, action?: ReactNode }) {
  return <header className="panel-heading">
    <h2>{icon}{title}</h2>
    {action}
  </header>
}

function MetricCard({ icon, label, value, scope }: {
  icon: ReactNode, label: string, value: number | null | undefined, scope: string,
}) {
  return <section className="editorial-metric">
    <div className="metric-label">{icon}<span>{label}</span></div>
    <strong aria-label={value == null ? 'Indisponível' : undefined}>{formatNumber(value)}</strong>
    <small>{value == null ? 'Indisponível' : scope}</small>
  </section>
}

function ProfileImage({ url, alternates, onUnavailable, className, name, portrait = false }: {
  url?: string, alternates?: string[], onUnavailable?: () => void, className: string, name?: string, portrait?: boolean,
}) {
  const [failedUrls, setFailedUrls] = useState<string[]>([])
  const candidates = [url, ...(alternates ?? [])].filter((link): link is string => !!link?.startsWith('https://'))
  const image = candidates.find(link => !failedUrls.includes(link))
  const words = name?.trim().replace(/^@/, '').split(/[\s._-]+/u).filter(Boolean) ?? []
  const initials = words.length > 1
    ? [words[0], words[words.length - 1]].map(word => Array.from(word)[0]).join('')
    : Array.from(words[0] ?? '').slice(0, 2).join('')
  if (!image) {
    return <span className={`${className} avatar-fallback`}
      role={portrait ? 'img' : undefined} aria-label={portrait ? `Foto indisponível para ${name}` : undefined}
      aria-hidden={portrait ? undefined : true}>
      {initials.toLocaleUpperCase('pt-BR') || <Users size={16} />}
    </span>
  }
  return <img key={image} className={className} src={image} alt={portrait ? `Foto de ${name}` : ''}
    referrerPolicy="no-referrer" loading={portrait ? 'eager' : 'lazy'} onError={() => {
      setFailedUrls(previous => [...previous.slice(-7), image])
      if (candidates.every(link => link === image || failedUrls.includes(link))) onUnavailable?.()
    }} />
}

function ChatPanel({ chat, selected }: { chat: Snapshot['chat'], selected: boolean }) {
  const [filter, setFilter] = useState('')
  const [paused, setPaused] = useState(false)
  const [cleared, setCleared] = useState<Set<string>>(() => new Set())
  const feed = useRef<HTMLDivElement>(null)
  const term = filter.trim().toLocaleLowerCase('pt-BR')
  const visible = chat.filter(message => !cleared.has(message.id) &&
    (!term || `${message.user} ${message.text}`.toLocaleLowerCase('pt-BR').includes(term)))

  useEffect(() => {
    if (!paused && feed.current) feed.current.scrollTop = feed.current.scrollHeight
  }, [paused, chat, term, selected])

  return <section className="chat-panel">
    <PanelHeading icon={<MessageCircle size={20} />} title="Chat ao vivo" action={<span className="chat-caption">Somente leitura</span>} />
    <div className="chat-tools">
      <label className="chat-filter">
        <Search size={15} aria-hidden="true" />
        <input aria-label="Filtrar comentários" placeholder="Filtrar comentários" value={filter}
          onChange={event => setFilter(event.target.value)} />
      </label>
      <button className="icon-button" type="button" aria-label={paused ? 'Retomar rolagem' : 'Pausar rolagem'}
        title={paused ? 'Retomar rolagem' : 'Pausar rolagem'} onClick={() => setPaused(value => !value)}>
        {paused ? <Play size={16} /> : <Pause size={16} />}
      </button>
      <button className="icon-button" type="button" aria-label="Limpar comentários desta visualização"
        title="Limpar visualização" onClick={() => setCleared(new Set(chat.map(message => message.id)))}>
        <Trash2 size={16} />
      </button>
    </div>
    <div className="chat-log" role="log" aria-label="Comentários recebidos" aria-live="off" ref={feed} tabIndex={0}>
      {visible.length === 0 && <p className="empty-state">{term ? 'Nenhum comentário encontrado.' : 'Aguardando comentários.'}</p>}
      {visible.map(message => <article className="chat-message" key={message.id}>
        <ProfileImage key={message.avatar} url={message.avatar} name={message.user} className="message-avatar" />
        <div>
          <header><strong>{message.user}</strong><time dateTime={new Date(message.at).toISOString()}>{formatClock(message.at)}</time></header>
          <p>{message.text}</p>
        </div>
      </article>)}
    </div>
  </section>
}

function EventsPanel({ snapshot }: { snapshot: Snapshot }) {
  return <div className="events-stack">
    <section className="events-panel">
      <PanelHeading icon={<Radio size={18} />} title="Eventos recentes" />
      <div className="events-log">
        {!snapshot.events.length && <p className="empty-state">Aguardando eventos.</p>}
        {[...snapshot.events].reverse().map(event => <article className="event-item" key={event.id}>
          <div className="event-content">{event.image && <ProfileImage url={event.image} className="event-image" />}
            <div><strong>{event.label}</strong>{event.detail && <p>{event.detail}</p>}</div></div>
          <time dateTime={new Date(event.at).toISOString()}>{formatClock(event.at)}</time>
        </article>)}
      </div>
    </section>
    {!!snapshot.supporters?.length && <section className="events-panel">
      <PanelHeading icon={<Gift size={18} />} title="Apoiadores da sessão" />
      <ol className="supporters-list">
        {snapshot.supporters.map(supporter => <li key={supporter.user}>
          <span>{supporter.user}</span>
          <strong>{formatNumber(supporter.gifts)} presentes</strong>
          {supporter.diamonds !== undefined && <small>{formatNumber(supporter.diamonds)} diamantes</small>}
        </li>)}
      </ol>
    </section>}
  </div>
}

const statusLabels: Record<Snapshot['status'], string> = {
  connecting: 'Consultando LIVE',
  live: 'Ao vivo',
  offline: 'Este perfil não está ao vivo',
  ended: 'LIVE encerrada',
  reconnecting: 'Reconectando',
  unavailable: 'Monitoramento indisponível',
  capacity: 'Limite de salas atingido',
}

function formatDuration(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor(totalSeconds / 60) % 60
  const seconds = totalSeconds % 60
  return [hours, minutes, seconds].map(part => String(part).padStart(2, '0')).join(':')
}

function BattlePanel({ battle, now }: { battle: NonNullable<Snapshot['battle']>, now: number }) {
  return <section className="events-panel">
    <PanelHeading icon={<Swords size={18} />} title="Batalha PK" />
    {battle.status && <p>{battle.status}</p>}
    {battle.endsAt != null && <p>Tempo restante {formatDuration(battle.endsAt - now)}</p>}
    <ul className="supporters-list">{battle.participants.map(participant => <li key={participant.user}>
      <ProfileImage key={participant.avatar} url={participant.avatar} name={participant.user} className="message-avatar" />
      <span>{participant.user}</span><strong>{formatNumber(participant.score)}</strong>
    </li>)}</ul>
    {battle.result && <p>{battle.result}</p>}
  </section>
}

function weightedAudience(history: Snapshot['history']) {
  let total = 0
  let duration = 0
  for (let index = 1; index < history.length; index++) {
    const previous = history[index - 1]
    const elapsed = history[index].at - previous.at
    if (previous.viewers == null || elapsed <= 0) continue
    total += previous.viewers * elapsed
    duration += elapsed
  }
  return duration > 0 ? total / duration : undefined
}

function Dashboard({ snapshot, onReset, onAvatarUnavailable }: { snapshot: Snapshot, onReset: () => void, onAvatarUnavailable: () => void }) {
  const [tab, setTab] = useState<Tab>('overview')
  const [actionsOpen, setActionsOpen] = useState(false)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!actionsOpen) return
    function dismiss(event: Event) {
      const target = event.target
      if (target instanceof Node && !actionsRef.current?.contains(target) && !toggleRef.current?.contains(target)) {
        setActionsOpen(false)
      }
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setActionsOpen(false)
        toggleRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [actionsOpen])
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const metrics = snapshot.metrics
  const observed = 'Desde o início do monitoramento'
  const average = weightedAudience(snapshot.history)
  const minutes = (metrics.observedSeconds ?? 0) / 60
  const commentsPerMinute = minutes >= 1 ? metrics.comments / minutes : undefined
  const rows = [
    { key: 'audiencia', label: 'Espectadores', icon: <Users size={17} />, value: metrics.viewers, scope: snapshot.status === 'live' ? 'Contagem ao vivo' : 'Última contagem' },
    { key: 'curtidas', label: 'Curtidas', icon: <Heart size={17} />, value: metrics.likes, scope: 'Total da LIVE' },
    { key: 'comentarios', label: 'Comentários', icon: <MessageCircle size={17} />, value: metrics.comments, scope: observed },
    { key: 'presentes', label: 'Presentes recebidos', icon: <Gift size={17} />, value: metrics.gifts, scope: observed },
    { key: 'diamantes', label: 'Diamantes', icon: <Sparkles size={17} />, value: metrics.diamonds, scope: observed },
    { key: 'seguidores', label: 'Novos seguidores', icon: <UserPlus size={17} />, value: metrics.follows, scope: observed },
    { key: 'compartilhamentos', label: 'Compartilhamentos', icon: <Share2 size={17} />, value: metrics.shares, scope: observed },
    { key: 'entradas', label: 'Entradas', icon: <Users size={17} />, value: metrics.joins, scope: observed },
    { key: 'inscricoes', label: 'Inscrições', icon: <ShieldCheck size={17} />, value: metrics.subscriptions, scope: observed },
    { key: 'pico', label: 'Pico de audiência', icon: <ChartNoAxesCombined size={17} />, value: metrics.peakViewers, scope: observed },
    { key: 'media', label: 'Média de audiência', icon: <Activity size={17} />, value: average, scope: 'Intervalos observados no gráfico' },
    { key: 'comentarios_por_minuto', label: 'Comentários por minuto', icon: <MessageCircle size={17} />, value: commentsPerMinute, scope: 'Por minuto conectado' },
  ]
  const exportCSV = () => {
    const data = rows.map(row => [row.key, row.value ?? '', row.scope].join(';')).join('\n')
    const objectUrl = URL.createObjectURL(new Blob(['\uFEFFmetrica;valor;escopo\n', data], { type: 'text/csv;charset=utf-8;' }))
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = 'live-monitor.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  }

  const displayName = snapshot.name || `@${snapshot.handle}`
  function openPreview(destination: 'chat' | 'events') {
    setTab(destination)
    document.getElementById(`nav-${destination}`)?.focus()
  }
  const latestComment = snapshot.chat.at(-1)
  const latestEvent = snapshot.events.at(-1)
  return <main className="editorial-dashboard" data-mobile-tab={tab}>
    <header className="editorial-profile">
      <div className="profile-card">
        <ProfileImage url={snapshot.avatar} alternates={snapshot.avatarAlternates} onUnavailable={onAvatarUnavailable} name={snapshot.name || snapshot.handle} className="editorial-portrait" portrait />
        <div className="profile-identity">
          <h1>{displayName}</h1>
          <div className="profile-meta">
            {snapshot.name && <span className="profile-handle">@{snapshot.handle}</span>}
            <span className="profile-status" data-status={snapshot.status}>
              <Radio size={15} />{statusLabels[snapshot.status]}
              {snapshot.status === 'live' && snapshot.startedAt != null && ` · ${formatDuration(now - snapshot.startedAt)}`}
            </span>
          </div>
          {snapshot.title && <p className="profile-title">{snapshot.title}</p>}
        </div>
      </div>
      <button ref={toggleRef} type="button" className="mobile-actions-toggle" aria-label="Ações da LIVE"
        aria-expanded={actionsOpen} aria-controls="session-actions" onClick={() => setActionsOpen(open => !open)}>
        <Ellipsis size={22} aria-hidden="true" />
      </button>
      <div id="session-actions" ref={actionsRef} className="session-actions" data-mobile-open={actionsOpen}
        onClick={() => {
          if (actionsOpen) {
            setActionsOpen(false)
            toggleRef.current?.focus()
          }
        }}>
        <button type="button" onClick={onReset}><Search size={15} />Trocar perfil</button>
        <a target="_blank" rel="noreferrer" href={officialLink(snapshot.handle)}><ExternalLink size={15} />Abrir no TikTok</a>
        <button type="button" onClick={exportCSV}><ArrowDownToLine size={15} />Exportar CSV</button>
      </div>
    </header>
    <div className="headline-metrics"><h2 className="pulse-label"><Activity size={20} />Pulso da LIVE</h2>{rows.slice(0, 3).map(({ key, ...row }) =>
      <MetricCard key={key} {...row} scope={key === 'comentarios' ? 'Nesta sessão' : row.scope} />)}</div>
    {snapshot.status === 'reconnecting' && <p className="report-alert" role="status">Reconectando. Exibindo as últimas informações recebidas.</p>}
    <div className="report-overview" id="panel-overview">
      <Suspense fallback={<section className="chart-panel"><p className="empty-state">Carregando gráfico…</p></section>}>
        <AudienceChart history={snapshot.history} now={now} summary={{ peak: metrics.peakViewers, average, joins: metrics.joins }} />
      </Suspense>
    </div>
    <div className="mobile-overview-preview">
      <button className="mobile-preview-row" type="button" onClick={() => openPreview('chat')}>
        <MessageCircle aria-hidden="true" size={20} />
        <span><strong>Último comentário</strong><small>{latestComment ? `${latestComment.user} · ${latestComment.text}` : 'Aguardando comentários.'}</small></span>
        <ChevronRight aria-hidden="true" size={16} />
      </button>
      <button className="mobile-preview-row" type="button" onClick={() => openPreview('events')}>
        <Radio aria-hidden="true" size={20} />
        <span><strong>Último evento</strong><small>{latestEvent ? [latestEvent.label, latestEvent.detail].filter(Boolean).join(' · ') : 'Aguardando eventos.'}</small></span>
        <ChevronRight aria-hidden="true" size={16} />
      </button>
    </div>
    <div className="editorial-report" data-tab={tab}>
      <div className="report-chat" id="panel-chat"><ChatPanel chat={snapshot.chat} selected={tab === 'chat'} /></div>
      <div className="report-secondary" id="panel-session" role="region" aria-label="Sessão monitorada" tabIndex={0}>
        <section className="additional-metrics">
          <PanelHeading icon={<Activity size={20} />} title="Métricas da sessão" />
          <div className="secondary-metrics">{rows.filter(row => ['presentes', 'diamantes', 'seguidores', 'compartilhamentos', 'inscricoes', 'comentarios_por_minuto'].includes(row.key))
            .map(({ key, ...row }) => <MetricCard key={key} {...row} scope="Nesta sessão" />)}</div>
        </section>
        <section className="session-details">
          <h2>Detalhes da sessão</h2>
          <dl>
            <div><dt>Início da LIVE</dt><dd>{snapshot.startedAt != null ? formatClock(snapshot.startedAt) : 'Indisponível'}</dd></div>
            <div><dt>Monitoramento</dt><dd>{formatDuration(now - snapshot.observedAt)}</dd></div>
            {snapshot.connectionMs !== undefined && <div><dt>Tempo de conexão</dt><dd>{formatNumber(snapshot.connectionMs / 1000)} s</dd></div>}
          </dl>
        </section>
      </div>
      <div className="report-events" id="panel-events" role="region" aria-label="Eventos e apoiadores" tabIndex={0}>
        {snapshot.battle && <BattlePanel battle={snapshot.battle} now={now} />}
        <EventsPanel snapshot={snapshot} />
      </div>
    </div>
    <nav className="report-tabs" aria-label="Visualização do painel">
      {([['overview', 'Resumo', ChartNoAxesCombined], ['chat', 'Chat', MessageCircle], ['session', 'Sessão', Activity], ['events', 'Eventos', Radio]] as const).map(([value, label, Icon]) =>
        <button type="button" id={`nav-${value}`} aria-controls={`panel-${value}`} aria-pressed={tab === value} onClick={() => setTab(value)} key={value}><Icon size={20} aria-hidden="true" />{label}</button>)}
    </nav>
  </main>
}

function officialLink(handle: string) {
  return `https://www.tiktok.com/@${encodeURIComponent(handle)}/live`
}


function App() {
  const reduceMotion = useReducedMotion()
  const [value, setValue] = useState('')
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [handleError, setHandleError] = useState('')
  const socketRef = useRef<ReturnType<typeof io> | null>(null)
  const active = useRef('')
  const requestNumber = useRef(0)
  const fieldRef = useRef<HTMLInputElement>(null)

  function subscribe(socket: ReturnType<typeof io>, handle: string) {
    const requestId = ++requestNumber.current
    setPending(true)
    setFeedback('')
    socket.timeout(10000).emit('monitor:subscribe', handle, (error: Error | null, reply?: { ok: boolean, error?: string }) => {
      if (active.current !== handle || requestNumber.current !== requestId) return
      setPending(false)
      if (error || !reply?.ok) setFeedback(reply?.error ?? 'A consulta demorou demais. Tente novamente.')
    })
  }

  useEffect(() => {
    const socket = io({ autoConnect: false, auth: { incremental: true } })
    socketRef.current = socket
    socket.on('connect', () => {
      if (active.current) subscribe(socket, active.current)
    })
    const onDisconnect = () => {
      setPending(false)
      setSnapshot(current => current?.status === 'live' ? { ...current, status: 'reconnecting' } : current)
    }
    socket.on('disconnect', onDisconnect)
    socket.on('connect_error', onDisconnect)
    socket.on('monitor:state', (incoming: Snapshot) => {
      if (incoming.handle !== active.current) return
      setSnapshot(incoming)
      setPending(false)
      setFeedback('')
      if (incoming.status === 'ended') active.current = ''
    })
    socket.on('monitor:update', (incoming: SnapshotUpdate) => {
      if (incoming.handle !== active.current) return
      setSnapshot(current => current?.handle === incoming.handle ? applyUpdate(current, incoming) : current)
    })
    socket.connect()
    return () => { socket.removeAllListeners(); socket.disconnect(); socketRef.current = null }
  }, [])

  function clearCurrent() {
    requestNumber.current++
    const socket = socketRef.current
    if (active.current && socket?.connected) socket.emit('monitor:leave')
    active.current = ''
    setPending(false)
    setSnapshot(undefined)
    setFeedback('')
    setHandleError('')
  }

  function reset() {
    clearCurrent()
    requestAnimationFrame(() => fieldRef.current?.focus())
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const handle = normalizeHandle(value)
    if (!validHandle(handle)) {
      reset()
      setHandleError(handle ? 'Use de 1 a 24 letras, números, pontos ou sublinhados. O usuário não pode começar nem terminar em ponto.'
        : 'Digite o @usuário de quem está ao vivo.')
      return
    }
    setHandleError('')
    active.current = handle
    setSnapshot(undefined)
    const socket = socketRef.current
    if (socket?.connected) subscribe(socket, handle)
    else setFeedback('O servidor está desconectado. A consulta será feita ao reconectar.')
  }

  const visibleDashboard = snapshot && (snapshot.status === 'live' ||
    (snapshot.status === 'reconnecting' && !!snapshot.roomId))
  const checkedHandle = snapshot?.handle || (validHandle(normalizeHandle(value)) ? normalizeHandle(value) : '')
  const status = snapshot?.status
  const statusText = feedback || (snapshot && (snapshot.message ?? statusLabels[snapshot.status]))

  return <>
    <Ambient />
    <div className="app-shell" data-view={visibleDashboard ? 'dashboard' : 'entry'}>
      {visibleDashboard ? <Dashboard key={snapshot.roomId ?? snapshot.handle} snapshot={snapshot} onReset={reset} onAvatarUnavailable={() => socketRef.current?.emit('monitor:refresh-avatar')} /> :
        <main className="hero">
          <LazyMotion features={domAnimation}><m.section className="editorial-intro" initial={reduceMotion ? false : { opacity: 0.6, y: 10 }}
            animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: 'easeOut' }}>
            <h1>Acompanhe a <em>LIVE.</em></h1>
            <p className="hero-caption">Audiência e chat em tempo real. Entre com o @ de quem está ao vivo.</p>
            <form className="search-form" data-invalid={Boolean(handleError)} onSubmit={submit}>
              <div className="search-field">
                {!value.trimStart().startsWith('@') && <span aria-hidden="true">@</span>}
                <input ref={fieldRef} name="handle" aria-label="Usuário do TikTok" autoCapitalize="off"
                  aria-invalid={handleError ? true : undefined} aria-describedby={handleError ? 'handle-error' : undefined}
                  autoComplete="off" spellCheck={false} maxLength={26} value={value}
                  placeholder="usuário do TikTok" onChange={event => {
                    const next = event.target.value
                    if ((active.current || snapshot) && normalizeHandle(next) !== (active.current || snapshot?.handle)) {
                      clearCurrent()
                    } else {
                      setHandleError('')
                      setFeedback('')
                    }
                    setValue(next)
                  }} />
                {value && <button type="button" className="icon-button" aria-label="Apagar usuário" onClick={() => {
                  reset()
                  setValue('')
                }}><X size={17} /></button>}
              </div>
              <button className="primary-button" disabled={pending} type="submit">
                {pending ? 'Consultando…' : 'Monitorar LIVE'} <ArrowRight size={18} />
              </button>
            </form>
            <p id="handle-error" className="search-error" role="alert">{handleError}</p>
            {statusText && <p className="feedback" role="status" data-status={status}><CircleHelp size={16} />{statusText}</p>}
            {!!checkedHandle && status && ['offline', 'ended', 'unavailable', 'capacity'].includes(status) &&
              <a className="secondary-button source-link" target="_blank" rel="noreferrer" href={officialLink(checkedHandle)}>
                <ExternalLink size={16} />Abrir LIVE no TikTok
              </a>}
          </m.section></LazyMotion>
        </main>}
    </div>
  </>
}

const root = document.getElementById('root')
if (!root) throw new Error('Elemento raiz não encontrado.')
createRoot(root).render(<App />)
