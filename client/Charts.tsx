import { teams, type Ball } from '../shared/cricket'

const colors = ['#1559c6', '#e0a106']
const W = 640,
  H = 220,
  pad = { left: 42, right: 16, top: 14, bottom: 30 }
const x0 = pad.left,
  plotW = W - pad.left - pad.right,
  plotH = H - pad.top - pad.bottom,
  y0 = pad.top + plotH

type Over = { over: number; runs: number; wickets: number; total: number }
// Runs, wickets and running total per over, from the recorded deliveries.
function perOver(balls: Ball[], innings: number) {
  const result: Over[] = []
  for (const b of balls) {
    if (b.innings !== innings) continue
    const o = (result[b.over - 1] ??= { over: b.over, runs: 0, wickets: 0, total: 0 })
    o.runs += b.runs
    o.wickets += Number(b.wicket)
    o.total = b.total
  }
  return result.filter(Boolean)
}
function ticks(max: number) {
  const step = max > 150 ? 50 : max > 60 ? 20 : max > 24 ? 10 : 5
  return Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step)
}
// Manhattan labels sit under each bar; worm labels sit at the end of each over.
function Axes({ max, offset }: { max: number; offset: number }) {
  return (
    <g className="axes">
      {ticks(max).map((t) => {
        const y = y0 - (t / max) * plotH
        return (
          <g key={t}>
            <line x1={x0} x2={W - pad.right} y1={y} y2={y} />
            <text x={x0 - 6} y={y + 4} textAnchor="end">
              {t}
            </text>
          </g>
        )
      })}
      {[1, 5, 10, 15, 20].map((o) => (
        <text key={o} x={x0 + ((o - offset) / 20) * plotW} y={H - 8} textAnchor="middle">
          {o}
        </text>
      ))}
    </g>
  )
}
function Legend() {
  return (
    <div className="legend row">
      {teams.map((t, i) => (
        <span key={t.code} className="row">
          <i style={{ background: colors[i] }} />
          {t.name}
        </span>
      ))}
    </div>
  )
}
export function Charts({ balls }: { balls: Ball[] }) {
  const innings = [perOver(balls, 1), perOver(balls, 2)]
  const target = balls.find((b) => b.innings === 2)?.target
  const runsMax = Math.max(12, ...innings.flat().map((o) => o.runs)) + 2
  const totalMax = Math.ceil(Math.max(40, target ?? 0, ...innings.flat().map((o) => o.total)) / 10) * 10 + 10
  const slot = plotW / 20
  const bar = slot * 0.38
  const point = (o: Over) => `${x0 + o.over * slot},${y0 - (o.total / totalMax) * plotH}`
  return (
    <div className="charts">
      <section>
        <div className="row">
          <h3>Manhattan</h3>
          <Legend />
        </div>
        <p>Runs in each over, numbered along the bottom. A red marker shows each wicket.</p>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Runs per over for each innings">
          <Axes max={runsMax} offset={0.5} />
          {innings.map((list, i) =>
            list.map((o) => {
              const x = x0 + (o.over - 1) * slot + slot * 0.1 + i * bar
              const h = (o.runs / runsMax) * plotH
              return (
                <g key={i + '-' + o.over}>
                  <rect x={x} y={y0 - h} width={bar} height={h} rx={2} fill={colors[i]}>
                    <title>
                      {teams[i].code} over {o.over}: {o.runs} runs
                      {o.wickets ? `, ${o.wickets} wicket${o.wickets > 1 ? 's' : ''}` : ''}
                    </title>
                  </rect>
                  {Array.from({ length: o.wickets }, (_, w) => (
                    <circle key={w} cx={x + bar / 2} cy={y0 - h - 6 - w * 9} r={3.5} className="wicket" />
                  ))}
                </g>
              )
            }),
          )}
        </svg>
      </section>
      <section>
        <div className="row">
          <h3>Worm</h3>
          <Legend />
        </div>
        <p>Total runs at the end of each over{target ? `. The dashed line is the target of ${target}.` : '.'}</p>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cumulative runs by over for each innings">
          <Axes max={totalMax} offset={0} />
          {target && (
            <line
              className="target"
              x1={x0}
              x2={W - pad.right}
              y1={y0 - (target / totalMax) * plotH}
              y2={y0 - (target / totalMax) * plotH}
            />
          )}
          {innings.map(
            (list, i) =>
              !!list.length && (
                <g key={i}>
                  <polyline
                    fill="none"
                    stroke={colors[i]}
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                    points={`${x0},${y0} ` + list.map(point).join(' ')}
                  />
                  {list
                    .filter((o) => o.wickets)
                    .map((o) => {
                      const [cx, cy] = point(o).split(',')
                      return <circle key={o.over} cx={cx} cy={cy} r={4} className="wicket" />
                    })}
                </g>
              ),
          )}
        </svg>
      </section>
    </div>
  )
}
