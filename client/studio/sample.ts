// A local test pattern. The recognition pipeline gets video pixels only.
export function sampleVideo() {
  const canvas = document.createElement('canvas')
  canvas.width = 1280
  canvas.height = 720
  const ctx = canvas.getContext('2d')!
  const start = performance.now()
  const scores = ['0/0  0.0', '1/0  0.1', '5/0  0.2', '6/0  0.3', '6/1  0.4', '8/1  0.5', '9/1  1.0']
  function paint() {
    const t = (performance.now() - start) / 1000
    ctx.fillStyle = '#102139'
    ctx.fillRect(0, 0, 1280, 720)
    for (let i = -8; i < 15; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#143556' : '#153d60'
      ctx.beginPath()
      const x = i * 110 + (t % 2) * 110
      ctx.moveTo(x, 0)
      ctx.lineTo(x + 110, 0)
      ctx.lineTo(x + 480, 720)
      ctx.lineTo(x + 370, 720)
      ctx.fill()
    }
    ctx.fillStyle = '#ffca53'
    ctx.font = 'bold 26px Arial'
    ctx.fillText('KRIKBUZZ   /   CAMERA TEST', 90, 116)
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 64px Arial'
    ctx.fillText('Home vs Visitors', 85, 210)
    ctx.font = '32px Arial'
    ctx.fillText('Test signal  •  ' + Math.floor(t) + 's', 90, 275)
    ctx.fillStyle = 'white'
    ctx.fillRect(89, 504, 487, 144)
    ctx.fillStyle = 'black'
    ctx.font = 'bold 76px Arial'
    ctx.fillText(scores[Math.min(scores.length - 1, Math.floor(t / 7))], 140, 602)
  }
  paint()
  const timer = window.setInterval(paint, 100)
  return { stream: canvas.captureStream(10), stop: () => clearInterval(timer) }
}
