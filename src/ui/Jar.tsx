/** A jar whose level follows the last measured growth. Without a measurement it stays at the feeding line. */
export function Jar({ percent, cold }: { percent: number | null; cold: boolean }) {
  const top = 214 - Math.min(150, 62 * (1 + Math.max(-0.5, (percent ?? 0) / 100)))
  return <svg className="art" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label={percent === null ? 'Starter jar' : `Starter jar, measured growth ${Math.round(percent)}%`}>
    <path fill={cold ? '#b9cdd0' : '#a9b98e'} d="M0 0h400v300H0z" /><path fill={cold ? '#9db6ba' : '#8fa274'} d="M0 222h400v78H0z" />
    <ellipse cx="206" cy="252" rx="96" ry="14" fill="#34151d" opacity=".25" />
    <path d="M132 64h136v170q0 18-18 18H150q-18 0-18-18z" fill="#fffaf0" opacity=".45" />
    <path d={`M136 ${top + 4}q32-12 64 0t64 0V234q0 14-14 14H150q-14 0-14-14z`} fill="#f3d9a4" />
    <g fill="#d9b06a">{[[158, 228, 7], [190, 214, 5], [222, 230, 8], [246, 212, 5], [172, 200, 4], [210, 192, 6]].filter(([, y]) => y! > top + 12).map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} />)}</g>
    <path d="M132 152h136" stroke="#b5480f" strokeWidth="3" strokeDasharray="7 6" /><path d="M132 64h136v170q0 18-18 18H150q-18 0-18-18z" fill="none" stroke="#fffaf0" strokeWidth="5" />
    <path d="M148 84v120" stroke="#fffaf0" strokeWidth="7" strokeLinecap="round" opacity=".8" /><rect x="122" y="42" width="156" height="28" rx="8" fill="#5a1a2b" />
  </svg>
}
