import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity, ArrowDownToLine, ArrowRight, AudioLines, ChartNoAxesCombined,
  CircleHelp, ExternalLink, Gift, Heart, MessageCircle, Pause, Play,
  Radio, Search, Share2, ShieldCheck, Sparkles, Swords, Trash2, UserPlus,
  Users, Wifi, X,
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

type Tab = 'overview' | 'chat' | 'events'

function Brand({ onReset }: { onReset: () => void }) {
  return <button className="brand" onClick={onReset} aria-label="Voltar para a busca">
    <span className="brand-icon"><AudioLines size={24} aria-hidden="true" /></span>
    <span><strong>LIVE Monitor</strong><small>TikTok</small></span>
  </button>
}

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

function ProfileImage({ url, className, name, portrait = false }: {
  url?: string, className: string, name?: string, portrait?: boolean,
}) {
  const [failedUrl, setFailedUrl] = useState<string>()
  const words = name?.trim().replace(/^@/, '').split(/[\s._-]+/u).filter(Boolean) ?? []
  const initials = words.length > 1
    ? [words[0], words[words.length - 1]].map(word => Array.from(word)[0]).join('')
    : Array.from(words[0] ?? '').slice(0, 2).join('')
  if (!url?.startsWith('https://') || failedUrl === url) {
    return <span className={`${className} avatar-fallback`}
      role={portrait ? 'img' : undefined} aria-label={portrait ? `Foto indisponível para ${name}` : undefined}
      aria-hidden={portrait ? undefined : true}>
      {initials.toLocaleUpperCase('pt-BR') || <Users size={16} />}
    </span>
  }
  return <img className={className} src={url} alt={portrait ? `Foto de ${name}` : ''}
    referrerPolicy="no-referrer" loading={portrait ? 'eager' : 'lazy'} onError={() => setFailedUrl(url)} />
}

function ChatPanel({ chat }: { chat: Snapshot['chat'] }) {
  const [filter, setFilter] = useState('')
  const [paused, setPaused] = useState(false)
  const [cleared, setCleared] = useState<Set<string>>(() => new Set())
  const feed = useRef<HTMLDivElement>(null)
  const term = filter.trim().toLocaleLowerCase('pt-BR')
  const visible = chat.filter(message => !cleared.has(message.id) &&
    (!term || `${message.user} ${message.text}`.toLocaleLowerCase('pt-BR').includes(term)))

  useEffect(() => {
    if (!paused && feed.current) feed.current.scrollTop = feed.current.scrollHeight
  }, [paused, chat, term])

  return <section className="chat-panel">
    <PanelHeading icon={<MessageCircle size={20} />} title="Chat ao vivo" action={<span className="chat-caption">Comentários públicos (somente leitura)</span>} />
    <details className="chat-options"><summary>Opções do chat</summary>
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
    </details>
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

function Dashboard({ snapshot, onReset }: { snapshot: Snapshot, onReset: () => void }) {
  const [tab, setTab] = useState<Tab>('overview')
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 760px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)')
    const update = () => setCompact(media.matches)
    media.addEventListener('change', update)
    update()
    return () => media.removeEventListener('change', update)
  }, [])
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
    { key: 'audiencia', label: 'Espectadores', icon: <Users size={17} />, value: metrics.viewers, scope: 'Última amostra' },
    { key: 'curtidas', label: 'Curtidas', icon: <Heart size={17} />, value: metrics.likes, scope: 'Total da LIVE' },
    { key: 'comentarios', label: 'Comentários', icon: <MessageCircle size={17} />, value: metrics.comments, scope: observed },
    { key: 'presentes', label: 'Presentes', icon: <Gift size={17} />, value: metrics.gifts, scope: observed },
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
  return <main className="editorial-dashboard">
    <aside className="editorial-profile">
      <div className="profile-card">
        <ProfileImage url={snapshot.avatar} name={snapshot.name || snapshot.handle} className="editorial-portrait" portrait />
        <div className="profile-identity">
          <h2>{displayName}</h2>
          {snapshot.name && <p className="profile-handle">@{snapshot.handle}</p>}
          <span className="profile-status" data-status={snapshot.status}><Radio size={16} />{statusLabels[snapshot.status]}</span>
          <a className="profile-link" target="_blank" rel="noreferrer" href={officialLink(snapshot.handle)}><ExternalLink size={15} />Abrir no TikTok</a>
        </div>
      </div>
      <details className="session-details" open>
        <summary>Detalhes da sessão</summary>
        <dl>
          <div><dt>Início da LIVE</dt><dd>{snapshot.startedAt != null ? formatClock(snapshot.startedAt) : 'Indisponível'}</dd></div>
          <div><dt>Tempo de LIVE</dt><dd>{snapshot.startedAt != null ? formatDuration(now - snapshot.startedAt) : 'Indisponível'}</dd></div>
          <div><dt>Monitoramento</dt><dd>{formatDuration(now - snapshot.observedAt)}</dd></div>
        </dl>
      </details>
      <div className="session-actions">
        <button type="button" onClick={onReset}><Search size={15} />Trocar perfil</button>
        <button type="button" onClick={exportCSV}><ArrowDownToLine size={15} />Exportar CSV</button>
      </div>
    </aside>
    <div className="editorial-report" data-tab={tab}>
      <header className="report-title">
        <h1>LIVE de {displayName}</h1>
        <p>{snapshot.title && <span>{snapshot.title}</span>}
          <span>{snapshot.startedAt != null ? `Ao vivo há ${formatDuration(now - snapshot.startedAt)}` : `Monitorando há ${formatDuration(now - snapshot.observedAt)}`}</span>
        </p>
      </header>
      {snapshot.status === 'reconnecting' && <p className="report-alert" role="status">Reconectando. Exibindo as últimas informações recebidas.</p>}
      <nav className="report-tabs" aria-label="Visualização do painel">
        {([['overview', 'Resumo'], ['chat', 'Chat'], ['events', 'Eventos']] as const).map(([value, label]) =>
          <button type="button" aria-pressed={tab === value} onClick={() => setTab(value)} key={value}>{label}</button>)}
      </nav>
      <div className="report-overview">
        <div className="headline-metrics">{rows.slice(0, 3).map(({ key, ...row }) =>
          <MetricCard key={key} {...row} scope={key === 'comentarios' ? 'Nesta sessão' : row.scope} />)}</div>
        <Suspense fallback={<section className="chart-panel"><p className="empty-state">Carregando gráfico…</p></section>}>
          {(!compact || tab === 'overview') && <AudienceChart history={snapshot.history} now={now} />}
        </Suspense>
      </div>
      <div className="report-chat"><ChatPanel chat={snapshot.chat} /></div>
      <div className="report-secondary">
        <details className="additional-metrics">
          <summary>Mais métricas da sessão</summary>
          <div className="secondary-metrics">{rows.slice(3).map(({ key, ...row }) => <MetricCard key={key} {...row} />)}</div>
        </details>
      </div>
      <div className="report-events">
        {snapshot.battle && <BattlePanel battle={snapshot.battle} now={now} />}
        <EventsPanel snapshot={snapshot} />
      </div>
    </div>
  </main>
}

function officialLink(handle: string) {
  return `https://www.tiktok.com/@${encodeURIComponent(handle)}/live`
}

const handlePattern = /^[a-z0-9_.]{2,24}$/
function normalize(value: string) { return value.trim().replace(/^@/, '').toLowerCase() }

function App() {
  const reduceMotion = useReducedMotion()
  const [value, setValue] = useState('')
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [transportReady, setTransportReady] = useState(false)
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState('')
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
    const socket = io({ autoConnect: false })
    socketRef.current = socket
    socket.on('connect', () => {
      setTransportReady(true)
      if (active.current) subscribe(socket, active.current)
    })
    const onDisconnect = () => {
      setTransportReady(false)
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
    socket.connect()
    return () => { socket.removeAllListeners(); socket.disconnect(); socketRef.current = null }
  }, [])

  function reset() {
    requestNumber.current++
    active.current = ''
    socketRef.current?.emit('monitor:leave')
    setPending(false)
    setSnapshot(undefined)
    setFeedback('')
    requestAnimationFrame(() => fieldRef.current?.focus())
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const handle = normalize(value)
    if (!handlePattern.test(handle) || handle.endsWith('.')) {
      setFeedback('Informe um @usuário válido, usando letras, números, pontos ou sublinhados.')
      fieldRef.current?.focus()
      return
    }
    active.current = handle
    setSnapshot(undefined)
    const socket = socketRef.current
    if (socket?.connected) subscribe(socket, handle)
    else setFeedback('O servidor está desconectado. A consulta será feita ao reconectar.')
  }

  const visibleDashboard = snapshot && (snapshot.status === 'live' ||
    (snapshot.status === 'reconnecting' && !!snapshot.roomId))
  const checkedHandle = snapshot?.handle || (handlePattern.test(normalize(value)) ? normalize(value) : '')
  const status = snapshot?.status
  const statusText = feedback || (snapshot && (snapshot.message ?? statusLabels[snapshot.status]))

  return <>
    <Ambient mode={visibleDashboard ? 'monitor' : pending || status === 'connecting' ? 'search' : 'idle'} />
    <div className="app-shell" data-view={visibleDashboard ? 'dashboard' : 'entry'}>
      <header className="topbar">
        <Brand onReset={reset} />
        <span className="status-pill" data-ready={transportReady}>
          <Wifi size={15} aria-hidden="true" />{transportReady ? 'Servidor conectado' : 'Conectando ao servidor'}
        </span>
      </header>
      {visibleDashboard ? <Dashboard key={snapshot.roomId ?? snapshot.handle} snapshot={snapshot} onReset={reset} /> :
        <main className="hero">
          <LazyMotion features={domAnimation}><m.section className="editorial-intro" initial={reduceMotion ? false : { opacity: 0.6, y: 10 }}
            animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: 'easeOut' }}>
            <h1>Acompanhe a <em>LIVE.</em></h1>
            <p className="hero-caption">Audiência e chat em tempo real. Entre com o @ de quem está ao vivo.</p>
            <form className="search-form" onSubmit={submit}>
              <div className="search-field">
                <span aria-hidden="true">@</span>
                <input ref={fieldRef} name="handle" aria-label="Usuário do TikTok" autoCapitalize="off"
                  autoComplete="off" spellCheck={false} maxLength={26} value={value}
                  placeholder="usuário do TikTok" onChange={event => { setValue(event.target.value); setFeedback('') }} />
                {value && <button type="button" className="icon-button" aria-label="Apagar usuário" onClick={() => {
                  reset()
                  setValue('')
                }}><X size={17} /></button>}
              </div>
              <button className="primary-button" disabled={pending} type="submit">
                {pending ? 'Consultando…' : 'Monitorar LIVE'} <ArrowRight size={18} />
              </button>
            </form>
            {statusText && <p className="feedback" role="status" data-status={status}><CircleHelp size={16} />{statusText}</p>}
            {!!checkedHandle && status && ['offline', 'ended', 'unavailable', 'capacity'].includes(status) &&
              <a className="secondary-button source-link" target="_blank" rel="noreferrer" href={officialLink(checkedHandle)}>
                <ExternalLink size={16} />Abrir LIVE no TikTok
              </a>}
          </m.section></LazyMotion>
        </main>}
      <footer className="page-footer">LIVE Monitor é um projeto independente, sem vínculo oficial com o TikTok.</footer>
    </div>
  </>
}

const root = document.getElementById('root')
if (!root) throw new Error('Elemento raiz não encontrado.')
createRoot(root).render(<App />)
