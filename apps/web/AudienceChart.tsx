import { useState } from 'react'
import { ChartNoAxesCombined } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Snapshot } from '../protocol.ts'

const shortClock = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short' })
const detailedClock = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'medium' })
const numberFormat = new Intl.NumberFormat('pt-BR')

export default function AudienceChart({ history, now, summary }: {
  history: Snapshot['history']
  now: number
  summary?: { peak?: number | null, average?: number | null, joins?: number | null }
}) {
  const [minutes, setMinutes] = useState(30)
  const points = history.filter(point => point.at >= now - minutes * 60_000)
  const available = points.filter((point): point is { at: number, viewers: number } => point.viewers != null)
  const latest = available.at(-1)
  const isFlat = latest != null && available.every(point => point.viewers === latest.viewers)
  const clock = points.length > 1 && points.at(-1)!.at - points[0].at < 180_000 ? detailedClock : shortClock
  return <section className="chart-panel">
    <header className="panel-heading">
      <h2><ChartNoAxesCombined size={20} />Evolução da audiência</h2>
      {summary && <dl className="chart-stats" aria-label="Audiência da sessão">
        {([['Pico', summary.peak], ['Média', summary.average], ['Entradas', summary.joins]] as const).map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd>{value == null ? '—' : value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</dd></div>)}
      </dl>}
      <select className="chart-period" aria-label="Período do gráfico" value={minutes}
        onChange={event => setMinutes(Number(event.target.value))}>
        {[5, 15, 30].map(value => <option key={value} value={value}>Últimos {value} min</option>)}
      </select>
    </header>
    {latest && <p className="chart-readout">Último ponto do gráfico · <strong>{numberFormat.format(latest.viewers)}</strong> espectadores <span>às {detailedClock.format(latest.at)}</span></p>}
    {available.length < 2
      ? <p className="chart-empty">{latest ? 'Aguardando mais amostras para traçar a evolução.' : 'Aguardando amostras de audiência.'}</p>
      : <div className="chart-wrap" role="img" aria-label={`Espectadores nos últimos ${minutes} minutos.${isFlat ? ' Sem variação nas amostras disponíveis.' : ''}`}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart data={points} margin={{ top: 12, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="rgba(235,224,247,.10)" />
            <XAxis dataKey="at" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={value => clock.format(value)}
              tick={{ fill: '#d5cdd9', fontSize: 11 }} minTickGap={28} tickMargin={8} tickSize={4} height={28} />
            <YAxis domain={isFlat && latest ? [Math.max(0, latest.viewers - 1), latest.viewers + 1] : ['auto', 'auto']}
              allowDecimals={false} tickFormatter={value => numberFormat.format(value)}
              tick={{ fill: '#d5cdd9', fontSize: 11 }} tickMargin={5} tickSize={3} width={47} />
            <Tooltip labelFormatter={value => detailedClock.format(Number(value))} formatter={value => numberFormat.format(Number(value))}
              contentStyle={{ background: '#19151e', border: '1px solid #655b6f', borderRadius: 6 }} />
            <Area fill="#25f4ee" fillOpacity={0.10} name="Espectadores" type="linear" dataKey="viewers" stroke="#00e9e8" strokeWidth={2}
              dot={false} isAnimationActive={false} connectNulls={false} />
            {latest && <ReferenceDot x={latest.at} y={latest.viewers} r={4} fill="#fff" stroke="#fff" />}
          </AreaChart>
        </ResponsiveContainer>
      </div>}
  </section>
}
