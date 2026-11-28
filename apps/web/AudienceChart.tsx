import { useState } from 'react'
import { ChartNoAxesCombined } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Snapshot } from '../protocol.ts'

const clockFormat = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short' })
const formatClock = (value: number) => clockFormat.format(new Date(value))
const numberFormat = new Intl.NumberFormat('pt-BR')

export default function AudienceChart({ history, now }: { history: Snapshot['history'], now: number }) {
  const [minutes, setMinutes] = useState(30)
  const points = history.filter(point => point.at >= now - minutes * 60_000)
  const available = points.filter(point => point.viewers != null)
  const latest = available.at(-1)
  return <section className="chart-panel">
    <header className="panel-heading">
      <h2><ChartNoAxesCombined size={20} />Evolução da audiência</h2>
      <select className="chart-period" aria-label="Período do gráfico" value={minutes}
        onChange={event => setMinutes(Number(event.target.value))}>
        {[5, 15, 30].map(value => <option key={value} value={value}>Últimos {value} minutos</option>)}
      </select>
    </header>
    {available.length < 2
      ? <p className="chart-empty">Aguardando amostras de audiência.</p>
      : <div className="chart-wrap" role="img" aria-label={`Espectadores nos últimos ${minutes} minutos. Última amostra: ${numberFormat.format(available.at(-1)!.viewers!)}.`}>
        {latest?.viewers != null && <span className="chart-last-value" aria-hidden="true">{numberFormat.format(latest.viewers)}</span>}
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart data={points} margin={{ top: 23, right: 12, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="attendance-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#00ece8" stopOpacity={0.48} />
                <stop offset="100%" stopColor="#00ece8" stopOpacity={0.025} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="rgba(235,224,247,.10)" />
            <XAxis dataKey="at" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={formatClock}
              tick={{ fill: '#d5cdd9', fontSize: 11 }} minTickGap={28} tickMargin={8} tickSize={4} height={28} />
            <YAxis domain={['auto', 'auto']} allowDecimals={false} tickFormatter={value => numberFormat.format(value)}
              tick={{ fill: '#d5cdd9', fontSize: 11 }} tickMargin={5} tickSize={3} width={47} />
            <Tooltip labelFormatter={value => formatClock(Number(value))} formatter={value => numberFormat.format(Number(value))}
              contentStyle={{ background: '#19151e', border: '1px solid #655b6f', borderRadius: 6 }} />
            <Area name="Espectadores" type="linear" dataKey="viewers" stroke="#00e9e8" strokeWidth={2}
              fill="url(#attendance-fill)" isAnimationActive={false} connectNulls={false} />
            {latest?.viewers != null && <ReferenceDot x={latest.at} y={latest.viewers} r={4} fill="#fff" stroke="#fff" />}
          </AreaChart>
        </ResponsiveContainer>
      </div>}
  </section>
}
